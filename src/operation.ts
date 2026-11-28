import type { Type }       from '@itrocks/class-type'
import { typeOf }          from '@itrocks/class-type'
import type { DataSource } from '@itrocks/storage'
import type { Entity }     from '@itrocks/storage'
import type { Identifier } from '@itrocks/storage'
import type { MayEntity }  from '@itrocks/storage'
import { declarationsOf }  from './event'
import { hasStorageEvent } from './event'
import { invoke }          from './event'

export interface AfterDeleteContext<S extends object = DataSource> extends Context<S>
{
	id?: Identifier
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
	const events = declarationsOf(typeOf(object), 'beforeSave')
	if (!events.length) {
		return save()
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

		const saved = await save()
		for (const callback of callbacks) {
			await callback(saved)
		}

		return saved
	})()
}

export function withStorageEvents<Base extends Type<EventDataSource>>(base: Base): Base
{
	return class extends base
	{

		override delete<T extends object>(object: Entity<T>, property?: keyof Entity<T>): Promise<T>
		{
			if (!hasStorageEvent(object, 'afterDelete')) {
				return super.delete(object, property)
			}

			const id = object.id

			return super.delete(object, property).then(async deleted => {
				await runAfterDelete(this, object, id)

				return deleted
			})
		}

		override save<T extends object>(object: MayEntity<T>): Promise<Entity<T>>
		{
			if (!hasStorageEvent(object, 'beforeSave')) {
				return super.save(object)
			}

			const existing = this.isObjectConnected(object) ? object : undefined

			return saveWithEvents(this, object, () => super.save(object), { existing })
		}

	}
}
