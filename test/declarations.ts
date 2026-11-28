import { AfterDelete }             from '@itrocks/storage-event'
import type { AfterDeleteContext } from '@itrocks/storage-event'
import { BeforeSave }              from '@itrocks/storage-event'
import type { BeforeSaveContext }  from '@itrocks/storage-event'

type WithCalls = { calls: string[] }

function afterDeleteProperty(object: WithCalls, context: AfterDeleteContext)
{
	object.calls.push(`after:${String(context.property)}:${context.id}`)
}

function beforeSaveProperty(object: WithCalls, context: BeforeSaveContext)
{
	object.calls.push(`before:${String(context.property)}`)
}

class ExternalHooks
{

	static afterDelete(object: WithCalls, context: AfterDeleteContext)
	{
		object.calls.push(`${this.name}:after:${context.id}`)
	}

	static beforeSave(object: WithCalls)
	{
		object.calls.push(`${this.name}:before`)
	}

}

@AfterDelete('afterDeleteByName')
@AfterDelete([ExternalHooks, 'afterDelete'] as const)
@BeforeSave('beforeSaveByName')
@BeforeSave(ExternalHooks, 'beforeSave')
export class Document
{

	calls: string[] = []

	@AfterDelete(afterDeleteProperty)
	@BeforeSave(beforeSaveProperty)
	title = ''

	constructor(
		public prefix = ['a', 'b'].join(':'),
		@AfterDelete(afterDeleteProperty)
		@BeforeSave(beforeSaveProperty)
		public code = ''
	) {}

	afterDeleteByName(context: AfterDeleteContext)
	{
		this.calls.push(`after:named:${context.id}`)
	}

	@AfterDelete()
	afterDeleteMethod(context: AfterDeleteContext)
	{
		this.calls.push(`after:method:${context.id}`)
	}

	@AfterDelete
	static afterDeleteStatic(object: Document, context: AfterDeleteContext)
	{
		object.calls.push(`${this.name}:after-method:${context.id}`)
	}

	beforeSaveByName()
	{
		this.calls.push('before:named')
	}

	@BeforeSave()
	async beforeSaveMethod(context: BeforeSaveContext)
	{
		await Promise.resolve()
		this.calls.push('before:method')
		context.afterSave(async saved => {
			await Promise.resolve()
			this.calls.push(`saved:${saved.id}`)
		})
	}

}
