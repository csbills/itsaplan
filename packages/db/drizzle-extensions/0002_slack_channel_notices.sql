CREATE TABLE "slack_channel_setting" (
	"project_id" integer PRIMARY KEY NOT NULL,
	"channel_id" text NOT NULL,
	"column_ids" integer[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "slack_channel_notice" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"issue_id" integer NOT NULL,
	"channel_id" text NOT NULL,
	"column_id" integer NOT NULL,
	"actor" jsonb,
	"status" text DEFAULT 'pending' NOT NULL,
	"ts" text,
	"thread_ts" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "slack_channel_setting" ADD CONSTRAINT "slack_channel_setting_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "slack_channel_notice" ADD CONSTRAINT "slack_channel_notice_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "slack_channel_notice" ADD CONSTRAINT "slack_channel_notice_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "slack_channel_notice_due_idx" ON "slack_channel_notice" USING btree ("next_attempt_at") WHERE "slack_channel_notice"."status" = 'pending';
--> statement-breakpoint
CREATE INDEX "slack_channel_notice_issue_idx" ON "slack_channel_notice" USING btree ("issue_id","channel_id");
--> statement-breakpoint
CREATE INDEX "slack_channel_notice_project_idx" ON "slack_channel_notice" USING btree ("project_id","id");
