import type { ObjectOrType } from '@itrocks/class-type'
import type { Type }         from '@itrocks/class-type'
import { typeOf }            from '@itrocks/class-type'
import type { DataSource }   from '@itrocks/storage'
import type { Entity }       from '@itrocks/storage'
import type { Identifier }   from '@itrocks/storage'
import type { MayEntity }    from '@itrocks/storage'
import { declarationsOf }    from './event'
import { hasStorageEvent }   from './event'
import { invoke }            from './event'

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

// Declare methods explicitly so the mixin can override them and call super.
interface EventDataSource
{
	delete<T extends object>(object: Entity<T>, property?: keyof Entity<T>): Promise<T>
	isObjectConnected<T extends object>(object: MayEntity<T>): object is Entity<T>
	save<T extends object>(object: MayEntity<T>): Promise<Entity<T>>
}

export const handlesStorageEvents = Symbol('handlesStorageEvents')

export function deleteWithEvents<Result, S extends object = DataSource>(
	source: S, target: ObjectOrType, id: unknown, key: PropertyKey, remove: () => Promise<Result>
): Promise<Result>
{
	const events = declarationsOf(typeOf(target), 'aroundDelete')
	return events.reduceRight((next, event) => () => {
		return invoke(event, target, { delete: next, id, key, source }) as Promise<Result>
	}, remove)()
}

export async function runAfterDelete<T extends object, S extends object = DataSource>(
	source: S, object: T, id?: Identifier
)
{
	const events = declarationsOf(typeOf(object), 'afterDelete')
	for (const event of events) {
		await invoke(event, object, { id, source })
	}
}

export function saveWithEvents<T extends object, S extends object = DataSource>(
	source: S, object: T, save: () => Promise<Entity<T>>, options?: { existing?: Entity<T> }
): Promise<Entity<T>>
{
	const type   = typeOf(object)
	const around = declarationsOf(type, 'aroundSave')
	const events = declarationsOf(type, 'beforeSave')
	const write  = around.reduceRight((next, event) => () => {
		return invoke(event, object, { existing: options?.existing, save: next, source }) as Promise<Entity<T>>
	}, save)
	if (!events.length) {
		return write()
	}

	const callbacks: ((saved: Entity) => void | Promise<void>)[] = []
	const context: BeforeSaveContext<S>                          = {
		afterSave(callback) {
			callbacks.push(callback)
		},
		existing: options?.existing,
		source
	}

	return (async () => {
		for (const event of events) {
			await invoke(event, object, context)
		}

		const saved = await write()
		for (const callback of callbacks) {
			await callback(saved)
		}

		return saved
	})()
}

export function withStorageEvents<Base extends Type<EventDataSource>>(
	base: Base & { [handlesStorageEvents]?: boolean }
): Base
{
	if (base[handlesStorageEvents]) return base

	return class extends base
	{

		override delete<T extends object>(object: Entity<T>, property?: keyof Entity<T>): Promise<T>
		{
			const after = hasStorageEvent(object, 'afterDelete')
			if (!after && !hasStorageEvent(object, 'aroundDelete')) {
				return super.delete(object, property)
			}

			const id      = object.id
			const key     = property ?? 'id'
			const deleted = deleteWithEvents(this, object, object[key], key, () => super.delete(object, property))
			if (!after) return deleted

			return deleted.then(async result => {
				await runAfterDelete(this, object, id)

				return result
			})
		}

		override save<T extends object>(object: MayEntity<T>): Promise<Entity<T>>
		{
			if (!hasStorageEvent(object, 'beforeSave') && !hasStorageEvent(object, 'aroundSave')) {
				return super.save(object)
			}

			const existing = this.isObjectConnected(object) ? object : undefined

			return saveWithEvents(this, object, () => super.save(object), { existing })
		}

	}
}
