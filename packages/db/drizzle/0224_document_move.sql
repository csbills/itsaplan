-- A page moved to another project changes the tree of both projects. The two counters are
-- taken in id order, so two pages moving between the same projects in opposite directions
-- cannot deadlock.
CREATE OR REPLACE FUNCTION rev_document()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  row_project_id integer;
BEGIN
  IF current_setting('app.document_rebalance', true) = 'true' THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD."project_id" <> NEW."project_id" THEN
    PERFORM bump_rev(
      'documents:' || least(OLD."project_id", NEW."project_id"),
      least(OLD."project_id", NEW."project_id")
    );
    PERFORM bump_rev(
      'documents:' || greatest(OLD."project_id", NEW."project_id"),
      greatest(OLD."project_id", NEW."project_id")
    );
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    row_project_id := OLD."project_id";
  ELSE
    row_project_id := NEW."project_id";
  END IF;
  PERFORM bump_rev('documents:' || row_project_id, row_project_id);
  RETURN NULL;
END;
$$;
