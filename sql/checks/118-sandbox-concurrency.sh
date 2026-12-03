#!/usr/bin/env bash
# Sandbox only for SQL118: two decisions on one slip at the same moment, against a local database
# that has the SQL118 chain (sql/checks/118-sandbox-base.sql lists it, then SQL118). Never run on
# Staging or Production. Usage: sql/checks/118-sandbox-concurrency.sh "<psql connection args>"
# Each round: an admin confirms and, at the same moment, the organizer (case 1) or a second admin
# call (case 2) rejects; both hold their transaction open for a moment. Exactly one decision may
# land, and an audit entry exists only when an admin's decision landed. Prints ok N/N per case.
set -u
PSQL="psql -X -q -t -A $1"
ROUNDS=${ROUNDS:-10}
F1=00000000-0000-4000-8000-0000000000f1
C1=00000000-0000-4000-8000-0000000000c1
A1=00000000-0000-4000-8000-0000000000a1
AD=00000000-0000-4000-8000-0000000000ad
as() { echo "select set_config('request.jwt.claim.sub', '$1', false); set role authenticated;"; }

for case in organizer admin; do
  ok=0
  for round in $(seq 1 "$ROUNDS"); do
    T=00000000-0000-4000-8000-$(printf '%012d' $((920000 + round)))
    P=00000000-0000-4000-8000-$(printf '%012d' $((930000 + round)))
    $PSQL >/dev/null <<SQL
delete from public.notifications where source_key = 'payment_rejected:$P';
delete from public.admin_audit_logs where target_id = '$P';
delete from public.payments where team_id = '$T'; delete from public.teams where id = '$T';
insert into public.teams (id, name, tournament_id, created_by, status) values ('$T', 'race $round', '$F1', '$C1', 'pending');
insert into public.payments (id, team_id, tournament_id, user_id, amount, promptpay, slip_url, status) values ('$P', '$T', '$F1', '$C1', 500, '0812345678', 'race_$round.png', 'pending');
SQL
    $PSQL >/dev/null 2>&1 <<SQL &
$(as $AD)
begin; select public.admin_review_payment('$P', 'confirm', 'ตรวจยอดแล้ว'); select pg_sleep(0.3); commit;
SQL
    if [ "$case" = organizer ]; then
      $PSQL >/dev/null 2>&1 <<SQL &
$(as $A1)
begin; select public.reject_payment_safely('$P', 'ยอดไม่ครบ'); select pg_sleep(0.3); commit;
SQL
    else
      $PSQL >/dev/null 2>&1 <<SQL &
$(as $AD)
begin; select public.admin_review_payment('$P', 'reject', 'ยอดไม่ครบ'); select pg_sleep(0.3); commit;
SQL
    fi
    wait
    result=$($PSQL <<SQL
select (select status from public.payments where id = '$P') || '|' || (select status from public.teams where id = '$T') || '|' ||
  (select count(1) from public.admin_audit_logs where target_id = '$P') || '|' ||
  coalesce((select string_agg(action, ',') from public.admin_audit_logs where target_id = '$P'), '');
SQL
)
    case "$result" in
      "confirmed|confirmed|1|payment.admin_confirm") ok=$((ok + 1)) ;;
      "rejected|pending|0|") [ "$case" = organizer ] && ok=$((ok + 1)) || echo "round $round: $result" ;;
      "rejected|pending|1|payment.admin_reject") [ "$case" = admin ] && ok=$((ok + 1)) || echo "round $round: $result" ;;
      *) echo "round $round ($case): $result" ;;
    esac
    $PSQL >/dev/null <<SQL
delete from public.notifications where source_key = 'payment_rejected:$P';
delete from public.admin_audit_logs where target_id = '$P';
delete from public.payments where team_id = '$T'; delete from public.teams where id = '$T';
SQL
  done
  echo "$case vs admin: ok $ok/$ROUNDS"
done
