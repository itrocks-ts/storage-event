import type { ObjectOrType }   from '@itrocks/class-type'
import { typeOf }              from '@itrocks/class-type'
import type { DataSource }     from '@itrocks/storage'
import type { Entity }         from '@itrocks/storage'
import type { Identifier }     from '@itrocks/storage'
import type { SearchType }     from '@itrocks/storage'
import { changedProperties }   from './changes'
import { changesBefore }       from './changes'
import type { PropertyChange } from './changes'
import { declarationsOf }      from './event'
import { invoke }              from './event'

export interface AfterChangeContext<S extends object = DataSource> extends Context<S>
{
	changes: readonly PropertyChange[]
	created: boolean
}

export interface AfterDeleteContext<S extends object = DataSource> extends Context<S>
{
	id?: Identifier
}

export interface AroundDeleteContext<S extends object = DataSource, Result = unknown> extends Context<S>
{
	delete(): Promise<Result>
	id:  unknown
	key: PropertyKey
}

export interface AroundSaveContext<S extends object = DataSource, T extends object = object> extends Context<S>
{
	existing?: Entity<T>
	save(): Promise<Entity<T>>
}

export interface BeforeSaveContext<S extends object = DataSource> extends Context<S>
{
	afterSave(callback: (saved: Entity) => void | Promise<void>): void
	existing?: Entity
}

interface Context<S extends object>
{
	property?: string | symbol
	source:    S
}

export async function deleteWithEvents<T extends object, Result>(
	source: DataSource,
	target: ObjectOrType<T>,
	id: unknown,
	key: keyof Entity<T>,
	remove: () => Promise<Result>,
	object?: Entity<T>
): Promise<Result>
{
	const type   = typeOf(target)
	const around = declarationsOf(type, 'aroundDelete')
	const after  = declarationsOf(type, 'afterDelete')
	let   deleted: (readonly [T, Identifier])[] = []

	const write = after.length ? async () => {
		const rows = (object && (key === 'id'))
			? [object]
			: await source.search(type, { [key]: id } as SearchType<T>)
		const before = rows.map(row => [row, row.id] as const)
		const result = await remove()
		deleted = before

		return result
	} : remove

	const result = await around.reduceRight((next, event) => () => {
		return invoke(event, target, { delete: next, id, key, source }) as Promise<Result>
	}, write)()
	for (const [row, id] of deleted) {
		for (const event of after) {
			await invoke(event, row, { id, source })
		}
	}
	return result
}

async function saveWithChanges<T extends object>(
	source: DataSource, object: T, save: () => Promise<Entity<T>>
): Promise<Entity<T>>
{
	const before  = await changesBefore(source, object)
	const saved   = await save()
	const changes = await changedProperties(source, saved, before)
	if (!changes.length) return saved

	for (const event of declarationsOf(typeOf(object), 'afterChange')) {
		const selected = (event.property === undefined)
			? changes
			: changes.filter(change => change.property === event.property)
		if (!selected.length) continue
		await invoke(event, saved, { changes: selected, created: before.created, source })
	}
	return saved
}

export async function saveWithEvents<T extends object>(
	source: DataSource, object: T, save: () => Promise<Entity<T>>
): Promise<Entity<T>>
{
	const type    = typeOf(object)
	const around  = declarationsOf(type, 'aroundSave')
	const changed = declarationsOf(type, 'afterChange')
	const events  = declarationsOf(type, 'beforeSave')
	if (!around.length && !events.length && !changed.length) {
		return save()
	}

	const existing = source.isObjectConnected(object) ? object : undefined
	const write    = around.reduceRight((next, event) => () =>
	{
		return invoke(event, object, { existing, save: next, source }) as Promise<Entity<T>>
	}, changed.length ? () => saveWithChanges(source, object, save) : save)
	if (!events.length) {
		return write()
	}

	const callbacks: ((saved: Entity) => void | Promise<void>)[] = []
	const context: BeforeSaveContext                          = {
		afterSave(callback)
		{
			callbacks.push(callback)
		},
		existing,
		source
	}

	for (const event of events) {
		await invoke(event, object, context)
	}

	const saved = await write()
	for (const callback of callbacks) {
		await callback(saved)
	}

	return saved
}
