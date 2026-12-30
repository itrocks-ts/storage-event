[![npm version](https://img.shields.io/npm/v/@itrocks/storage-event?logo=npm)](https://www.npmjs.org/package/@itrocks/storage-event)
[![npm downloads](https://img.shields.io/npm/dm/@itrocks/storage-event)](https://www.npmjs.org/package/@itrocks/storage-event)
[![GitHub](https://img.shields.io/github/last-commit/itrocks-ts/storage-event?color=2dba4e&label=commit&logo=github)](https://github.com/itrocks-ts/storage-event)
[![issues](https://img.shields.io/github/issues/itrocks-ts/storage-event)](https://github.com/itrocks-ts/storage-event/issues)
[![discord](https://img.shields.io/discord/1314141024020467782?color=7289da&label=discord&logo=white)](https://25.re/ditr)

# storage-event

Runs class-specific events around storage operations.

*This documentation was written by an artificial intelligence and may contain errors or approximations.
It has not yet been fully reviewed by a human. If anything seems unclear or incomplete,
please feel free to contact the author of this package.*

## Installation

```sh
npm i @itrocks/storage-event
```

## Declare events

Use TypeScript's `experimentalDecorators` option. Emit `.d.ts` files alongside compiled JavaScript to use
the decorators on constructor parameter properties.

```ts
import { AfterDelete }             from '@itrocks/storage-event'
import type { AfterDeleteContext } from '@itrocks/storage-event'
import { BeforeSave }              from '@itrocks/storage-event'
import type { BeforeSaveContext }  from '@itrocks/storage-event'

function recordDeletion(document: Document, { id }: AfterDeleteContext)
{
	console.info('Removed document', id, document.title)
}

class SearchIndex
{

	static remove(document: Document, { id }: AfterDeleteContext)
	{
		console.info('Remove indexed document', id, document.title)
	}

}

@AfterDelete(recordDeletion)
export class Document
{

	lastModified = new Date()

	constructor(
		@BeforeSave('normaliseTitle')
		@AfterDelete(SearchIndex, 'remove')
		public title: string
	) {}

	normaliseTitle({ property }: BeforeSaveContext)
	{
		if (property === 'title') {
			this.title = this.title.trim()
		}
	}

	@BeforeSave
	updateLastModified()
	{
		this.lastModified = new Date()
	}

}
```

The event decorators accept the same forms on classes, fields and constructor parameter properties.

- `'methodName'` calls a method on the stored object with the event context.
- `OtherClass, 'methodName'` or `[OtherClass, 'methodName']` calls a static method with the object and context.
- `functionName` passes a function reference and calls it with the object and context.

Put `@BeforeSave`, `@BeforeSave()`, `@AfterDelete`, or `@AfterDelete()` directly on a method to call that method.
An instance method receives the context. A static method receives the object followed by the context.

Handlers run in declaration registration order, with inherited handlers first. Identical declarations run once.
The context supplies `source`, the storage adapter, and `property` for a field or constructor parameter property.
For saving, `existing` is the object being updated when it is already connected. Register a continuation with
`context.afterSave(saved => ...)` when a before-save handler needs the saved entity after a successful write.
For deletion, `id` is the identifier captured before the adapter disconnected the object.

Use `@AroundSave` or `@AroundDelete` when related work must run in the same transaction as the write. The handler
opens its transaction, calls the continuation exactly once and returns its result.

```ts
AroundSave(async (document, { save, source }) => source.transaction(async () => {
	const saved = await save()
	await updateSearchIndex(source, saved)
	return saved
}))(Document)
```

Use `context.save()` for saving and `context.delete()` for deletion. The deletion context has the lookup `key`
and `id` value. A deletion by identifier passes the stored class to the handler. Around handlers nest in
registration order, with the first handler outermost.

## Changed values

`AfterChange` accepts the same class, property and method forms as the other event decorators.
Its context contains `source`, `created` and `changes`, an array of `{ property, before, after }` snapshots.
`created` is true when no stored record existed before the write, even if the object already had an identifier.
A property registration receives only its own change. A class registration receives all changed properties.
Unchanged saves and failed writes do not invoke the event. Without a subscriber, saving performs no comparison read.

```ts
import { AfterChange }             from '@itrocks/storage-event'
import type { AfterChangeContext } from '@itrocks/storage-event'

function notify(document: Document, { changes }: AfterChangeContext)
{
	console.info(document, changes)
}

@AfterChange(notify)
class Document
{

	title = ''

}
```

Comparison reads the persisted runtime class and captures stable values before the write, then compares them with
saved values. Date snapshots preserve their timestamp. Object references compare by identifier; collections compare
those identifiers in their collection order. Embedded JSON retains its structure and fields instead of collapsing an
embedded identifier. Null and undefined compare equally; invalid dates are absent. New empty text and collections
are omitted. Getters, `Store(false)` and `SkipWrite` properties are excluded.
Reflection requires registered class files and adjacent TypeScript declarations, as provided by it.rocks.

The event runs after the adapter write and inside all `AroundSave` continuations. A surrounding transaction can
therefore roll back both the object and an observer's work if that observer fails. The event does not open a
transaction itself. `BeforeSave` handlers still run before those continuations; their normalisation is included in
the stored comparison. Existing `context.afterSave()` callbacks retain their timing after the around-save chain.

## Use with it.rocks

Installing the package activates events on the configured data source when the framework loads the module configuration.
See [data source integration](docs/dependencies.md).
