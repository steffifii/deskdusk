# The daily backup as a Cloud Run job. See docs/DEPLOY.md, "Daily backup".
FROM postgres:17
COPY db-backup.sh /db-backup.sh
ENTRYPOINT ["bash", "/db-backup.sh"]
