BEGIN;
-- Helpers de ejecución con privilegios del invocador, sin administración ni DDL.
GRANT EXECUTE ON FUNCTION nucleo_jobs.job_table_format(text,text) TO nucleo_app;
GRANT EXECUTE ON FUNCTION nucleo_jobs.job_table_run(text,text,text) TO nucleo_app;
COMMIT;
