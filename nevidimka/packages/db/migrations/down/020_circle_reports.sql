drop trigger circle_daily_step_log on circle_progress;
drop function circle_record_steps();
drop function circle_report_act(uuid,text,uuid,uuid,date,text,text,text,bytea,boolean,uuid[]);
drop table circle_comments, circle_reactions, circle_reports, circle_daily_steps;
