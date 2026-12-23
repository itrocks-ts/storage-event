import { baseType }           from '@itrocks/class-type'
import { typeOf }             from '@itrocks/class-type'
import { ReflectClass }       from '@itrocks/reflect'
import type { DataSource }    from '@itrocks/storage'
import { JSON as JSON_STORE } from '@itrocks/store'
import { skipWriteOf }        from '@itrocks/store'
import { storeFormatOf }      from '@itrocks/store'
import { storeOf }            from '@itrocks/store'
import { isDeepStrictEqual }  from 'node:util'

export interface PropertyChange
{
	after:    unknown
	before:   unknown
	property: string | symbol
}

interface Snapshot
{
	created: boolean
	values:  Map<string | symbol, unknown>
}

export async function changedProperties(source: DataSource, object: object, snapshot: Snapshot)
{
	const changes: PropertyChange[] = []
	const values                   = await propertyValues(source, object)
	for (const [property, after] of values) {
		const before = snapshot.values.get(property) ?? null
		if (isDeepStrictEqual(before, after)) continue
		if (snapshot.created && ((after === '') || (Array.isArray(after) && !after.length))) continue
		changes.push({ after, before, property })
	}
	return changes
}

export async function changesBefore(source: DataSource, object: object): Promise<Snapshot>
{
	const stored = source.isObjectConnected(object)
		? await source.read(typeOf(object), object.id)
		: undefined
	return {
		created: !stored,
		values:  stored
			? await propertyValues(source, stored)
			: new Map()
	}
}

async function propertyValues(source: DataSource, object: object)
{
	const values = new Map<string | symbol, unknown>()
	for (const property of new ReflectClass(object).properties) {
		const name = property.name
		if (!(name in object) || (storeOf(object, name) === false) || skipWriteOf(object, name)) continue
		let prototype: object | null = baseType(typeOf(object)).prototype
		while (prototype && !Object.getOwnPropertyDescriptor(prototype, name)) {
			prototype = Object.getPrototypeOf(prototype)
		}
		if (prototype && Object.getOwnPropertyDescriptor(prototype, name)?.get) continue
		values.set(name, storedValue(await property.value, source, storeFormatOf(object, name) === JSON_STORE))
	}
	return values
}

function storedValue(value: unknown, source: DataSource, embedded = false): unknown
{
	if (value instanceof Date) {
		return Number.isNaN(value.getTime())
			? null
			: new Date(value.getTime())
	}
	if (Array.isArray(value)) {
		return value.map(item => storedValue(item, source, embedded))
	}
	if (value && (typeof value === 'object')) {
		if (!embedded && source.isObjectConnected(value)) return value.id
		return Object.fromEntries(Object.entries(value)
			.filter(([name]) => storeOf(value, name as keyof typeof value) !== false)
			.sort(([left], [right]) => left.localeCompare(right))
			.map(([name, item]) => [name, storedValue(item, source, embedded)]))
	}
	return value ?? null
}
