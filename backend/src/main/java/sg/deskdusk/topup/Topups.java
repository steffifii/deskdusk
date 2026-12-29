package sg.deskdusk.topup;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.auth.Access;
import sg.deskdusk.auth.CurrentUser;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.SgTime;
import sg.deskdusk.wallet.Ledger;

/** Card top-ups. Opening the payment page adds no money: only Stripe's own message (or the reconcile command) does. */
@Service
class Topups {

  record Topup(
      UUID id, UUID walletId, UUID paidByUserId, long amountCents, String currency, String stripePaymentIntentId,
      String stripeCheckoutSessionId, String status, UUID walletTransactionId, OffsetDateTime createdAt, OffsetDateTime completedAt) {}

  /** The app sends the person to checkoutUrl. */
  record Started(Topup topup, String checkoutUrl) {}

  /** walletName and relation as in TopupTargets. newBalanceCents is null when the balance isn't theirs to see. */
  record Result(Topup topup, String walletName, boolean ownWallet, Long newBalanceCents) {}

  /** For the platform admin. */
  record AdminView(
      UUID id, UUID walletId, UUID paidByUserId, long amountCents, String currency, String stripePaymentIntentId,
      String stripeCheckoutSessionId, String status, UUID walletTransactionId, OffsetDateTime createdAt, OffsetDateTime completedAt,
      String paidByName, String walletOwnerName) {}

  enum Outcome { CREDITED, ALREADY_DONE, NOT_OURS, DOES_NOT_MATCH }

  static final long MIN_CENTS = 500, MAX_CENTS = 100_000;

  private static final Logger log = LoggerFactory.getLogger(Topups.class);

  private final JdbcClient jdbc;
  private final Access access;
  private final TopupTargets targets;
  private final StripeSettings settings;
  private final Checkout checkout;
  private final Ledger ledger;

  Topups(JdbcClient jdbc, Access access, TopupTargets targets, StripeSettings settings, Checkout checkout, Ledger ledger) {
    this.jdbc = jdbc;
    this.access = access;
    this.targets = targets;
    this.settings = settings;
    this.checkout = checkout;
    this.ledger = ledger;
  }

  List<TopupTargets.Target> targets(CurrentUser user, UUID orgId) {
    access.requireMember(user, orgId);
    return targets.in(user.id(), orgId);
  }

  /** Not one transaction on purpose: a slow answer from Stripe must not hold database locks. */
  Started start(CurrentUser user, UUID orgId, UUID walletId, Long amountCents) {
    if (orgId == null || walletId == null) throw ApiException.invalid("Pick a wallet to top up.");
    TopupTargets.Target target = targets(user, orgId).stream().filter(t -> t.walletId().equals(walletId)).findFirst()
        .orElseThrow(() -> ApiException.forbidden("You can't top up that wallet."));
    if (amountCents == null || amountCents < MIN_CENTS || amountCents > MAX_CENTS) {
      throw ApiException.invalid("Top-ups must be between S$5 and S$1,000.");
    }
    if (!settings.on()) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "payments_off", "Card top-ups aren't set up on this server yet.");
    }
    UUID id = UUID.randomUUID();
    jdbc.sql("INSERT INTO wallet_topups (id, wallet_id, paid_by_user_id, amount_cents) VALUES (:id, :wallet, :user, :amount)")
        .param("id", id).param("wallet", walletId).param("user", user.id()).param("amount", amountCents).update();
    Checkout.Session session;
    try {
      session = checkout.create(new Checkout.Order(id, walletId, user.id(), amountCents, target.ownerName()));
    } catch (Checkout.Unavailable e) {
      log.error("Stripe refused or didn't answer: {}", e.getCause().getMessage());
      fail(id);
      throw new ApiException(HttpStatus.BAD_GATEWAY, "payments_unavailable", "We couldn't reach the card payment page. Nothing was charged. Please try again.");
    }
    jdbc.sql("UPDATE wallet_topups SET stripe_checkout_session_id = :session WHERE id = :id").param("session", session.id()).param("id", id).update();
    return new Started(find(id), session.url());
  }

  /** For the page people return to after paying. Only the payer can look. */
  Result result(CurrentUser user, UUID id) {
    Topup topup = find(id);
    if (topup == null || !topup.paidByUserId().equals(user.id())) throw ApiException.notFound("Top-up not found.");
    record Wallet(UUID userId, String name) {}
    Wallet wallet = jdbc.sql("""
            SELECT w.user_id, coalesce(u.full_name, o.name || ' company wallet') AS name
              FROM wallets w LEFT JOIN users u ON u.id = w.user_id LEFT JOIN organisations o ON o.id = w.org_id WHERE w.id = :id""")
        .param("id", topup.walletId()).query(Wallet.class).single();
    boolean own = user.id().equals(wallet.userId());
    return new Result(topup, own ? "My wallet" : wallet.name(), own, targets.visibleBalance(user.id(), topup.walletId()));
  }

  /**
   * Adds a paid session's money to the wallet, once. The lock makes two messages about one payment take turns, and
   * only a waiting top-up is credited. rebuild: re-create a top-up that a restored backup has lost.
   */
  @Transactional
  Outcome settle(Checkout.Session session, boolean rebuild) {
    UUID id = uuid(session, "topupId");
    if (id == null || !session.paid()) return Outcome.NOT_OURS;
    boolean sgd = "sgd".equalsIgnoreCase(session.currency());
    Topup topup = lock(id);
    if (topup == null) {
      if (!rebuild || !sgd || session.amountCents() == null || !canRebuild(session)) return Outcome.NOT_OURS;
      jdbc.sql("""
              INSERT INTO wallet_topups (id, wallet_id, paid_by_user_id, amount_cents, stripe_checkout_session_id)
              VALUES (:id, :wallet, :payer, :amount, :session) ON CONFLICT DO NOTHING""")
          .param("id", id).param("wallet", uuid(session, "walletId")).param("payer", uuid(session, "payerId"))
          .param("amount", session.amountCents()).param("session", session.id()).update();
      topup = lock(id);
      if (topup == null) return Outcome.DOES_NOT_MATCH;
    }
    if (topup.status().equals("succeeded")) return Outcome.ALREADY_DONE;
    boolean matches = topup.status().equals("pending") && sgd && Long.valueOf(topup.amountCents()).equals(session.amountCents())
        && (topup.stripeCheckoutSessionId() == null || topup.stripeCheckoutSessionId().equals(session.id()));
    if (!matches) {
      log.error("Top-up {} ({}) doesn't match the paid Stripe session {}. Nothing was credited; check it by hand.", id, topup.status(), session.id());
      return Outcome.DOES_NOT_MATCH;
    }
    String description = jdbc.sql("""
            SELECT CASE WHEN w.user_id = p.id THEN 'Wallet top-up' ELSE 'Top-up from ' || p.full_name END
              FROM wallets w, users p WHERE w.id = :wallet AND p.id = :payer""")
        .param("wallet", topup.walletId()).param("payer", topup.paidByUserId()).query(String.class).single();
    UUID txn = ledger.post(new Ledger.Entry(topup.walletId(), "topup", topup.amountCents(), "wallet_topup", id, topup.paidByUserId(), description, null));
    jdbc.sql("""
            UPDATE wallet_topups SET status = 'succeeded', wallet_transaction_id = :txn, stripe_checkout_session_id = :session,
                   stripe_payment_intent_id = :intent, completed_at = now() WHERE id = :id""")
        .param("txn", txn).param("session", session.id()).param("intent", session.paymentIntentId()).param("id", id).update();
    return Outcome.CREDITED;
  }

  /** The card was declined, or the page expired. Never touches a top-up that was paid. */
  @Transactional
  boolean failed(Checkout.Session session) {
    UUID id = uuid(session, "topupId");
    return id != null && fail(id);
  }

  private boolean fail(UUID id) {
    return jdbc.sql("UPDATE wallet_topups SET status = 'failed', completed_at = now() WHERE id = :id AND status = 'pending'").param("id", id).update() == 1;
  }

  private boolean canRebuild(Checkout.Session session) {
    return jdbc.sql("SELECT EXISTS (SELECT 1 FROM wallets WHERE id = :wallet) AND EXISTS (SELECT 1 FROM users WHERE id = :payer)")
        .param("wallet", uuid(session, "walletId")).param("payer", uuid(session, "payerId")).query(Boolean.class).single();
  }

  private Topup lock(UUID id) {
    return query("WHERE id = :id FOR UPDATE", id);
  }

  private Topup find(UUID id) {
    return query("WHERE id = :id", id);
  }

  List<AdminView> all() {
    return jdbc.sql("""
            SELECT t.*, p.full_name AS paid_by, coalesce(u.full_name, o.name || ' (company)') AS owner
              FROM wallet_topups t JOIN users p ON p.id = t.paid_by_user_id JOIN wallets w ON w.id = t.wallet_id
              LEFT JOIN users u ON u.id = w.user_id LEFT JOIN organisations o ON o.id = w.org_id
             ORDER BY t.created_at DESC, t.id""")
        .query((rs, n) -> {
          Topup t = topup(rs, n);
          return new AdminView(t.id, t.walletId, t.paidByUserId, t.amountCents, t.currency, t.stripePaymentIntentId, t.stripeCheckoutSessionId,
              t.status, t.walletTransactionId, t.createdAt, t.completedAt, rs.getString("paid_by"), rs.getString("owner"));
        }).list();
  }

  private Topup query(String filter, UUID id) {
    return jdbc.sql("SELECT * FROM wallet_topups " + filter).param("id", id).query(Topups::topup).optional().orElse(null);
  }

  private static Topup topup(ResultSet rs, int n) throws SQLException {
    return new Topup(
        rs.getObject("id", UUID.class), rs.getObject("wallet_id", UUID.class), rs.getObject("paid_by_user_id", UUID.class),
        rs.getLong("amount_cents"), rs.getString("currency"), rs.getString("stripe_payment_intent_id"),
        rs.getString("stripe_checkout_session_id"), rs.getString("status"), rs.getObject("wallet_transaction_id", UUID.class),
        SgTime.read(rs, "created_at"), SgTime.read(rs, "completed_at"));
  }

  private static UUID uuid(Checkout.Session session, String key) {
    String value = session.metadata() == null ? null : session.metadata().get(key);
    try {
      return value == null ? null : UUID.fromString(value);
    } catch (IllegalArgumentException e) {
      return null;
    }
  }
}
