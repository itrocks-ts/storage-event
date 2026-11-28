# Data source integration

Installing the package activates the events through the framework's module configuration:

```yaml
compose:
  '@itrocks/storage:DataSource': .
```

The package entry point exports `HasStorageEvents` alongside the decorators.

The mixin uses the shared `DataSource` entry points `save()`, `delete()` and `deleteId()`. Data source adapters
implement `persist()` and `remove()`, or delegate to the shared entry points when wrapping them.

Each event runs once per operation. When deleting by a key that can match several rows, post-delete
handlers receive each matching object after the deletion succeeds. A handler failure propagates to the caller.
