package sg.deskdusk.wallet;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import sg.deskdusk.auth.Access;
import sg.deskdusk.auth.CurrentUser;
import sg.deskdusk.common.ApiException;
import sg.deskdusk.common.SgTime;

/** Reading wallets, and choosing which one pays. Moving money is the Ledger's job. */
@Service
public class Wallets {

  public record Summary(UUID walletId, long balanceCents, String currency) {}

  /** A ledger row, with the wallet it belongs to. */
  public record Transaction(
      UUID id, long seq, UUID walletId, String txnType, long amountCents, long balanceAfterCents, String referenceType,
      UUID referenceId, UUID createdByUserId, String description, OffsetDateTime createdAt,
      String walletName, boolean ownWallet, String byName) {}

  private final JdbcClient jdbc;
  private final Access access;

  Wallets(JdbcClient jdbc, Access access) {
    this.jdbc = jdbc;
    this.access = access;
  }

  Summary mine(CurrentUser user) {
    return jdbc.sql("SELECT id AS wallet_id, balance_cents, currency FROM wallets WHERE user_id = :user")
        .param("user", user.id()).query(Summary.class).optional()
        .orElseThrow(() -> ApiException.notFound("Wallet not found."));
  }

  public long balance(UUID walletId) {
    return jdbc.sql("SELECT balance_cents FROM wallets WHERE id = :id").param("id", walletId).query(Long.class).single();
  }

  /** Everyone can pay from their own wallet. Only a manager of the company may pay from the company's. */
  public UUID paying(CurrentUser user, UUID orgId, String payFrom) {
    if (payFrom == null || payFrom.equals("own")) return mine(user).walletId();
    if (!payFrom.equals("company")) throw ApiException.invalid("Pick a wallet to pay from.");
    if (orgId == null) throw ApiException.invalid("Pick the company to pay for.");
    access.requireRole(user, orgId, "manager");
    return jdbc.sql("SELECT id FROM wallets WHERE org_id = :org").param("org", orgId).query(UUID.class).optional()
        .orElseThrow(() -> ApiException.notFound("This company has no wallet yet."));
  }

  /** My wallet's history, newest first, plus payments I made from a company wallet and their refunds. */
  List<Transaction> myTransactions(CurrentUser user) {
    return transactions(user, """
             WHERE w.user_id = :user
                OR (w.org_id IS NOT NULL AND t.txn_type IN ('room_booking', 'pantry_purchase') AND t.created_by_user_id = :user)
                OR (w.org_id IS NOT NULL AND t.txn_type = 'refund'
                    AND t.reference_id IN (SELECT id FROM bookings WHERE booked_by_user_id = :user))""", null);
  }

  /** The caller checks that this person manages the company. */
  public List<Transaction> companyTransactions(CurrentUser user, UUID orgId) {
    return transactions(user, " WHERE w.org_id = :org", orgId);
  }

  private List<Transaction> transactions(CurrentUser user, String filter, UUID orgId) {
    return jdbc.sql("""
            SELECT t.*, w.user_id = :user AS own_wallet, o.name AS org_name, maker.full_name AS maker
              FROM wallet_transactions t
              JOIN wallets w ON w.id = t.wallet_id
              LEFT JOIN organisations o ON o.id = w.org_id
              LEFT JOIN users maker ON maker.id = t.created_by_user_id
            """ + filter + " ORDER BY t.seq DESC")
        .param("user", user.id()).param("org", orgId, java.sql.Types.OTHER)
        .query((rs, n) -> {
          String org = rs.getString("org_name");
          return new Transaction(
              rs.getObject("id", UUID.class), rs.getLong("seq"), rs.getObject("wallet_id", UUID.class), rs.getString("txn_type"),
              rs.getLong("amount_cents"), rs.getLong("balance_after_cents"), rs.getString("reference_type"),
              rs.getObject("reference_id", UUID.class), rs.getObject("created_by_user_id", UUID.class),
              rs.getString("description"), SgTime.read(rs, "created_at"),
              org == null ? "My wallet" : org + " company wallet", org == null, org == null ? null : rs.getString("maker"));
        }).list();
  }
}
