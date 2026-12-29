package sg.deskdusk.wallet;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import sg.deskdusk.common.ApiException;

/** The only code that moves money: adds a ledger row and updates the wallet's balance together. */
@Component
public class Ledger {

  /** amountCents: positive = money in, negative = money out. createdAt: null = now. */
  public record Entry(
      UUID walletId, String type, long amountCents, String referenceType, UUID referenceId,
      UUID createdByUserId, String description, OffsetDateTime createdAt) {}

  private final JdbcClient jdbc;

  Ledger(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** Returns the new ledger row's id. The caller's transaction also saves whatever the money was for. */
  @Transactional(propagation = Propagation.MANDATORY)
  public UUID post(Entry e) {
    // the row lock makes simultaneous payments from one wallet wait for each other
    long balance = jdbc.sql("SELECT balance_cents FROM wallets WHERE id = :id FOR UPDATE")
        .param("id", e.walletId())
        .query(Long.class).optional()
        .orElseThrow(() -> ApiException.notFound("Wallet not found."));
    long after = Math.addExact(balance, e.amountCents());
    if (after < 0) {
      throw new ApiException(HttpStatus.PAYMENT_REQUIRED, "insufficient_funds", "Not enough money in your wallet. Top up and try again.");
    }
    jdbc.sql("UPDATE wallets SET balance_cents = :after WHERE id = :id").param("after", after).param("id", e.walletId()).update();
    return jdbc.sql("""
            INSERT INTO wallet_transactions (wallet_id, txn_type, amount_cents, balance_after_cents, reference_type,
                                             reference_id, created_by_user_id, description, created_at)
            VALUES (:wallet, CAST(:type AS wallet_txn_type), :amount, :after, :refType, :ref, :by, :description,
                    coalesce(CAST(:at AS timestamptz), now()))
            RETURNING id""")
        .param("wallet", e.walletId())
        .param("type", e.type())
        .param("amount", e.amountCents())
        .param("after", after)
        .param("refType", e.referenceType())
        .param("ref", e.referenceId())
        .param("by", e.createdByUserId())
        .param("description", e.description())
        .param("at", e.createdAt())
        .query(UUID.class).single();
  }
}
