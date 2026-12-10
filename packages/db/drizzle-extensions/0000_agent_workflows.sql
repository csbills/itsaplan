CREATE TABLE "agent_workflow" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_workflow_trigger" (
	"id" serial PRIMARY KEY NOT NULL,
	"workflow_id" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"type" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"column_id" integer,
	"label_id" integer,
	"issue_type_id" integer,
	"cron" text,
	"next_run_at" timestamp with time zone,
	"last_triggered_at" timestamp with time zone,
	"prompt" text DEFAULT '' NOT NULL,
	"entry_step_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_workflow_step" (
	"id" serial PRIMARY KEY NOT NULL,
	"workflow_id" integer NOT NULL,
	"step_key" text NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"agent_id" integer NOT NULL,
	"prompt" text DEFAULT '' NOT NULL,
	"role" text DEFAULT 'worker' NOT NULL,
	"send_back_to_step_key" text,
	"max_rounds" integer DEFAULT 3 NOT NULL,
	"on_max_rounds" text DEFAULT 'fail' NOT NULL,
	"continue_conversation" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_workflow_run" (
	"id" serial PRIMARY KEY NOT NULL,
	"workflow_id" integer NOT NULL,
	"project_id" integer NOT NULL,
	"trigger_id" integer,
	"trigger_type" text NOT NULL,
	"trigger_summary" text DEFAULT '' NOT NULL,
	"issue_id" integer,
	"started_by_user_id" text,
	"requested_by_user_id" text,
	"status" text DEFAULT 'running' NOT NULL,
	"input_prompt" text DEFAULT '' NOT NULL,
	"current_step_key" text,
	"current_round" integer DEFAULT 1 NOT NULL,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_workflow_step_run" (
	"id" serial PRIMARY KEY NOT NULL,
	"workflow_run_id" integer NOT NULL,
	"step_id" integer,
	"step_key" text NOT NULL,
	"step_name" text NOT NULL,
	"step_role" text DEFAULT 'worker' NOT NULL,
	"agent_id" integer,
	"agent_name" text NOT NULL,
	"agent_run_id" integer,
	"sequence" integer NOT NULL,
	"round" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"task_prompt" text DEFAULT '' NOT NULL,
	"feedback_notes" text,
	"output" text,
	"decision" text,
	"decision_notes" text,
	"sent_back_to_step_key" text,
	"input_tokens" integer,
	"output_tokens" integer,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "agent_workflow" ADD CONSTRAINT "agent_workflow_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow" ADD CONSTRAINT "agent_workflow_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_trigger" ADD CONSTRAINT "agent_workflow_trigger_workflow_id_agent_workflow_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."agent_workflow"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_trigger" ADD CONSTRAINT "agent_workflow_trigger_column_id_project_column_id_fk" FOREIGN KEY ("column_id") REFERENCES "public"."project_column"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_trigger" ADD CONSTRAINT "agent_workflow_trigger_label_id_label_id_fk" FOREIGN KEY ("label_id") REFERENCES "public"."label"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_trigger" ADD CONSTRAINT "agent_workflow_trigger_issue_type_id_issue_type_id_fk" FOREIGN KEY ("issue_type_id") REFERENCES "public"."issue_type"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_step" ADD CONSTRAINT "agent_workflow_step_workflow_id_agent_workflow_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."agent_workflow"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_step" ADD CONSTRAINT "agent_workflow_step_agent_id_ai_agent_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."ai_agent"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_run" ADD CONSTRAINT "agent_workflow_run_workflow_id_agent_workflow_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."agent_workflow"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_run" ADD CONSTRAINT "agent_workflow_run_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_run" ADD CONSTRAINT "agent_workflow_run_trigger_id_agent_workflow_trigger_id_fk" FOREIGN KEY ("trigger_id") REFERENCES "public"."agent_workflow_trigger"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_run" ADD CONSTRAINT "agent_workflow_run_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_run" ADD CONSTRAINT "agent_workflow_run_started_by_user_id_user_id_fk" FOREIGN KEY ("started_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_run" ADD CONSTRAINT "agent_workflow_run_requested_by_user_id_user_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_step_run" ADD CONSTRAINT "agent_workflow_step_run_workflow_run_id_agent_workflow_run_id_fk" FOREIGN KEY ("workflow_run_id") REFERENCES "public"."agent_workflow_run"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_step_run" ADD CONSTRAINT "agent_workflow_step_run_step_id_agent_workflow_step_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."agent_workflow_step"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_step_run" ADD CONSTRAINT "agent_workflow_step_run_agent_id_ai_agent_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."ai_agent"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agent_workflow_step_run" ADD CONSTRAINT "agent_workflow_step_run_agent_run_id_agent_run_id_fk" FOREIGN KEY ("agent_run_id") REFERENCES "public"."agent_run"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "agent_workflow_project_idx" ON "agent_workflow" USING btree ("project_id");
--> statement-breakpoint
CREATE INDEX "agent_workflow_trigger_workflow_idx" ON "agent_workflow_trigger" USING btree ("workflow_id","position");
--> statement-breakpoint
CREATE INDEX "agent_workflow_trigger_cron_idx" ON "agent_workflow_trigger" USING btree ("type","enabled","next_run_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "agent_workflow_step_key_uidx" ON "agent_workflow_step" USING btree ("workflow_id","step_key");
--> statement-breakpoint
CREATE INDEX "agent_workflow_step_pos_idx" ON "agent_workflow_step" USING btree ("workflow_id","position");
--> statement-breakpoint
CREATE INDEX "agent_workflow_run_workflow_idx" ON "agent_workflow_run" USING btree ("workflow_id","id");
--> statement-breakpoint
CREATE INDEX "agent_workflow_run_project_status_idx" ON "agent_workflow_run" USING btree ("project_id","status");
--> statement-breakpoint
CREATE INDEX "agent_workflow_run_issue_idx" ON "agent_workflow_run" USING btree ("issue_id");
--> statement-breakpoint
CREATE INDEX "agent_workflow_step_run_run_seq_idx" ON "agent_workflow_step_run" USING btree ("workflow_run_id","sequence");
--> statement-breakpoint
CREATE INDEX "agent_workflow_step_run_agent_run_idx" ON "agent_workflow_step_run" USING btree ("agent_run_id");
--> statement-breakpoint
CREATE FUNCTION rev_agent_workflow_direct() RETURNS trigger AS $$
DECLARE
  p integer;
BEGIN
  p := CASE WHEN TG_OP = 'DELETE' THEN OLD.project_id ELSE NEW.project_id END;
  IF p IS NOT NULL THEN
    PERFORM bump_rev('workflows:' || p, p);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE FUNCTION rev_agent_workflow_step_run() RETURNS trigger AS $$
DECLARE
  run_id integer;
  p integer;
BEGIN
  run_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.workflow_run_id ELSE NEW.workflow_run_id END;
  SELECT project_id INTO p FROM agent_workflow_run WHERE id = run_id;
  IF p IS NOT NULL THEN
    PERFORM bump_rev('workflows:' || p, p);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER agent_workflow_rev AFTER INSERT OR UPDATE OR DELETE ON agent_workflow
  FOR EACH ROW EXECUTE FUNCTION rev_agent_workflow_direct();
--> statement-breakpoint
CREATE TRIGGER agent_workflow_run_rev AFTER INSERT OR UPDATE OR DELETE ON agent_workflow_run
  FOR EACH ROW EXECUTE FUNCTION rev_agent_workflow_direct();
--> statement-breakpoint
CREATE TRIGGER agent_workflow_step_run_rev AFTER INSERT OR UPDATE OR DELETE ON agent_workflow_step_run
  FOR EACH ROW EXECUTE FUNCTION rev_agent_workflow_step_run();
