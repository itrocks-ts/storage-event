import { File }                    from '@itrocks/class-file'
import { AfterChange }             from '@itrocks/storage-event'
import type { AfterChangeContext } from '@itrocks/storage-event'
import type { PropertyChange }     from '@itrocks/storage-event'
import { JSON as JSON_STORE }      from '@itrocks/store'
import { SkipWrite }               from '@itrocks/store'
import { Store }                   from '@itrocks/store'

function changedFunction(object: ChangingRecord)
{
	object.forms.push('function')
}

@File(__filename)
@AfterChange('changed')
export class ChangingRecord
{

	assigned: Reference[] = []

	@Store(JSON_STORE)
	embedded?: { id: number, label: string }

	@Store(false)
	events: (readonly PropertyChange[])[] = []

	@Store(false)
	ephemeral = ''

	@Store(false)
	forms: string[] = []

	optional?: string

	priority?: Reference

	@SkipWrite()
	readonlyValue = ''

	text = ''

	when?: Date

	changed({ changes }: AfterChangeContext)
	{
		this.events.push(changes)
	}

	get derived()
	{
		throw new Error('Computed getters must not be evaluated for change detection')
	}

}


// The external hooks must exist before their decorator applications.
class ExternalHooks
{

	static changed(object: ChangingRecord)
	{
		object.forms.push('external')
	}

}

@File(__filename)
@AfterChange(changedFunction)
@AfterChange(ExternalHooks, 'changed')
@AfterChange([ExternalHooks, 'changed'] as const)
export class DecoratorForms extends ChangingRecord
{

	constructor(@AfterChange('parameterChanged') public code = '')
	{
		super()
	}

	@AfterChange()
	instanceChanged()
	{
		this.forms.push('instance')
	}

	parameterChanged({ changes, property }: AfterChangeContext)
	{
		if ((property === 'code') && (changes.length === 1)) {
			this.forms.push('parameter')
		}
	}

	@AfterChange
	static staticChanged(object: DecoratorForms)
	{
		object.forms.push('static')
	}

}

export class Reference
{

	id = 0

	label = ''

}
