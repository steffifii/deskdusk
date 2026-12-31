# The daily backup as a container. See docs/DEPLOY.md, "Backups".
FROM postgres:17
COPY db-backup.sh /db-backup.sh
ENTRYPOINT ["bash", "/db-backup.sh"]
