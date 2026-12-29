# DeskDusk backend

Spring Boot (Java 21) and PostgreSQL 17. The plan and progress are in `../docs/BACKEND_PLAN.md`.

Run these from the `backend` folder. In Windows PowerShell use `.\mvnw.cmd` instead of `./mvnw`.
Maven downloads itself the first time.

## Run the tests

    ./mvnw test

They use a real, temporary PostgreSQL. Docker isn't needed. Expect 2 to 3 minutes on Windows.

## Try the server without Docker

    ./mvnw spring-boot:test-run

Wait for "Started DeskDuskApplication" (1 to 2 minutes), then open http://localhost:8080/api/health. The database is temporary: its data is gone when you press Ctrl+C.

## Run it with a database that keeps its data

Pick **one** of these for the database.

### With Docker

1. Install and start [Docker Desktop](https://www.docker.com/products/docker-desktop/).
2. Copy `.env.example` to `.env` and choose a database password.
3. `docker compose up -d`
4. `./mvnw spring-boot:run`

To look inside the database: `docker compose exec db psql -U deskdusk`

`docker compose down` stops the database and keeps the data. `docker compose down -v` **deletes** the data.

If you change the password in `.env` later, the existing database keeps its old one.

### With PostgreSQL 17 already installed on this computer

1. In pgAdmin, open the Query Tool as the `postgres` user and run these two lines one at a time, with your own
   password:

       CREATE ROLE deskdusk LOGIN PASSWORD 'choose-a-local-password';
       CREATE DATABASE deskdusk OWNER deskdusk;

2. Copy `.env.example` to `.env`, enter the same password, and change the port in `DATABASE_URL` if yours
   isn't 5432.
3. `./mvnw spring-boot:run`

Either way, Flyway creates or updates the tables when the server starts.

If the server stops with `'url' must start with "jdbc"`, it can't find your settings: check that `backend/.env`
exists and that you started the server from the `backend` folder.

## Changing the database

- Migrations are in `src/main/resources/db/migration`. Never edit one that has been committed; add the next number.
- Update `../deskdusk_schema.sql` (the readable copy) and `../frontend/src/types/index.ts` as well. Tests fail if the
  copy and the migrations differ, or if the demo data no longer loads.
