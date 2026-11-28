import type { ObjectOrType } from '@itrocks/class-type'
import { DataSource }        from '@itrocks/storage'
import type { Entity }       from '@itrocks/storage'
import type { Identifier }   from '@itrocks/storage'
import type { MayEntity }    from '@itrocks/storage'
import { deleteWithEvents }  from './operation'
import { saveWithEvents }    from './operation'

export abstract class HasStorageEvents extends DataSource
{

	override delete<T extends object>(object: Entity<T>, property: keyof Entity<T> = 'id'): Promise<T>
	{
		return deleteWithEvents(this, object, object[property], property, () => super.delete(object, property), object)
	}

	override deleteId<T extends object>(
		target: ObjectOrType<T>, id: Identifier, property: keyof Entity<T> = 'id'
	): Promise<void>
	{
		return deleteWithEvents(this, target, id, property, async () => super.deleteId(target, id, property))
	}

	override save<T extends object>(object: MayEntity<T>): Promise<Entity<T>>
	{
		return saveWithEvents(this, object, () => super.save(object))
	}

}
