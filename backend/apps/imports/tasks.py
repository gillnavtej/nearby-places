from celery import shared_task

from .processor import run_job


@shared_task(name="imports.run_job")
def run_import_job(job_id):
    run_job(job_id)
