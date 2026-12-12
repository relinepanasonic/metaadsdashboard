-- Clear any saved Opus/Sonnet choice in Autopilot, so it uses the default (Haiku 4.5).
update autopilot_settings set model = null where model is not null;
