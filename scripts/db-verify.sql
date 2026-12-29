-- One line per problem; nothing when all is well. Run by db-verify.sh.
SELECT 'Wallet ' || w.id || ' shows ' || w.balance_cents || ' cents, its ledger says ' || coalesce(sum(t.amount_cents), 0)
  FROM wallets w LEFT JOIN wallet_transactions t ON t.wallet_id = w.id
 GROUP BY w.id HAVING w.balance_cents <> coalesce(sum(t.amount_cents), 0)
UNION ALL
SELECT 'Ledger row ' || id || ' has the wrong balance after it'
  FROM (SELECT id, balance_after_cents, sum(amount_cents) OVER (PARTITION BY wallet_id ORDER BY seq) AS expected FROM wallet_transactions) l
 WHERE balance_after_cents <> expected
UNION ALL
SELECT 'Top-up ' || p.id || ' does not match its ledger row'
  FROM wallet_topups p LEFT JOIN wallet_transactions t ON t.id = p.wallet_transaction_id
 WHERE p.status = 'succeeded' AND (t.id IS NULL OR t.wallet_id <> p.wallet_id OR t.amount_cents <> p.amount_cents)
UNION ALL
SELECT 'Ledger row ' || t.id || ' is a top-up that no top-up points to'
  FROM wallet_transactions t WHERE t.txn_type = 'topup' AND NOT EXISTS (SELECT 1 FROM wallet_topups p WHERE p.wallet_transaction_id = t.id)
UNION ALL
SELECT 'Booking ' || b.id || ' does not match its payment'
  FROM bookings b JOIN wallet_transactions t ON t.id = b.wallet_transaction_id WHERE t.amount_cents <> -b.price_cents
UNION ALL
SELECT 'No wallet for ' || full_name FROM users u WHERE NOT EXISTS (SELECT 1 FROM wallets w WHERE w.user_id = u.id)
UNION ALL
SELECT 'No wallet for ' || name FROM organisations o WHERE NOT EXISTS (SELECT 1 FROM wallets w WHERE w.org_id = o.id)
UNION ALL
SELECT 'The protection of ' || name || ' is missing'
  FROM unnest(ARRAY['wallet_transactions_append_only', 'audit_log_append_only']) AS name
 WHERE NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = name AND tgenabled = 'O')
UNION ALL
SELECT 'Database update ' || version || ' did not finish' FROM flyway_schema_history WHERE NOT success;
