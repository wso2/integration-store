# Integrator Store backend

Backend for the Integrator (Connector) Store. A scheduled job syncs Ballerina Central, validates the data and publishes an immutable snapshot. A read-only GraphQL service serves that snapshot to the store UI.

## Layout

| Path         | Purpose                                                                                                                                                                             |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `service/`   | Ballerina package `choreolabs/integrator_store_backend`. Read-only GraphQL API (`POST /`, root path, port 8090). Deployed as a Choreo component (`service/.choreo/component.yaml`). |
| `scheduler/` | Ballerina package `choreolabs/integrator_store_scheduler`. Scheduled sync from Ballerina Central, validation and snapshot publication.                                              |
| `db/`        | Database schema (`schema.sql`, placeholder).                                                                                                                                        |

End-to-end tests live in `../e2e` (mock Central, backend, UI).

## Build and test

Requires Ballerina 2201.14.1.

```bash
cd service   && bal build && bal test
cd ../scheduler && bal build && bal test
```

## Status

Early development. The GraphQL resolvers, sync, enrichment and publication are not implemented yet.
