create unique index notifications_match_high_unique
  on notifications (user_id, (payload ->> 'matchId'))
  where kind = 'match_high';
