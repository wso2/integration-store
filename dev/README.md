# Local development database

`docker-compose.yml` starts a PostgreSQL 16 server for local development. It is not used by any deployment.

The password is read from the environment, so set it before starting:

```bash
export POSTGRES_PASSWORD=<choose a password>
docker compose -f dev/docker-compose.yml up -d
```

The server listens on `127.0.0.1:5432`, with user `integrator_store` and database `integrator_store`. Data is kept in the named volume `postgres-data`.

To stop it, keeping the data:

```bash
docker compose -f dev/docker-compose.yml down
```

To stop it and delete the data:

```bash
docker compose -f dev/docker-compose.yml down -v
```

To create the tables, apply `db/schema.sql` to the running database.
