# Data source integration

*This documentation was written by an artificial intelligence and may contain errors or approximations.
It has not yet been fully reviewed by a human. If anything seems unclear or incomplete,
please feel free to contact the author of this package.*

`withStorageEvents` wraps `save()` and `delete()` on a concrete data source. For an application using
[`@itrocks/mysql-maintainer`](https://github.com/itrocks-ts/mysql-maintainer), the class exported by the
application's adapter module can be defined as follows.

```ts
import { Mysql as MaintainedMysql } from '@itrocks/mysql-maintainer'
import { withStorageEvents }        from '@itrocks/storage-event'

export const Mysql = withStorageEvents(MaintainedMysql)
```

Select that class in the application's data source composition. The mixin awaits `BeforeSave` handlers before
calling the adapter and runs `AfterDelete` handlers after a successful call. A handler failure propagates to the
caller. Transaction boundaries follow the adapter's implementation.

An adapter implementing its own operation boundaries can use `hasStorageEvent(type, event)`, with event names
`beforeSave` and `afterDelete`, to check for handlers. Use `saveWithEvents(source, object, save, { existing })`
for a write, passing `existing` on updates. Call `runAfterDelete(source, object, id)` for each deleted object
after a successful deletion. Use these helpers directly when the adapter owns the operation's event dispatch.
