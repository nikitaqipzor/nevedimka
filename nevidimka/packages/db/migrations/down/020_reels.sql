-- Reverting a populated install needs a separate retention/export decision.
do $$ begin
  if exists (select from reel_versions) or exists (select from reel_assets) then
    raise exception 'Reels data present. Roll back the worker first and preserve the tables.';
  end if;
end $$;
drop table reel_versions, reel_assets;
