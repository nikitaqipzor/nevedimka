-- Reverts only the opt-in room data introduced by 017.
drop function circle_act(uuid,text,uuid,uuid,text,text,int,bytea,boolean);
drop function circle_enter(text,text,text,bytea,boolean);
drop function circle_roster();
drop function circle_actor(text);
drop table circle_visits, circle_gifts, circle_progress, circle_activities,
           circle_invites, circle_members, circle_rooms;
