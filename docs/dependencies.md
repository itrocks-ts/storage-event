# Data source integration

*This documentation was written by an artificial intelligence and may contain errors or approximations.
It has not yet been fully reviewed by a human. If anything seems unclear or incomplete,
please feel free to contact the author of this package.*

`withStorageEvents` wraps `save()` and `delete()` on a concrete data source. For example, the class exported by an
application's adapter module can be defined as follows.

```ts
import { Mysql as BaseMysql } from '@itrocks/mysql'
import { withStorageEvents }  from '@itrocks/storage-event'

export const Mysql = withStorageEvents(BaseMysql)
```

Select that class in the application's data source composition. The mixin awaits `BeforeSave` handlers before
calling the adapter and runs `AfterDelete` handlers after a successful call. Around handlers wrap the write
itself and can supply a transaction. A handler failure propagates to the caller.

An adapter implementing its own operation boundaries can use `saveWithEvents(source, object, save, { existing })`
for a write, passing `existing` on updates. Wrap a deletion with `deleteWithEvents(source, target, id, key, remove)`.
Call `runAfterDelete(source, object, id)` for each deleted object after a successful deletion.
Set the static `[handlesStorageEvents]` property to `true` on an adapter that dispatches its own events.
`withStorageEvents` returns such an adapter directly.
