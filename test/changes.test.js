require('@itrocks/class-file/automation')

const assert               = require('node:assert/strict')
const { execFileSync }     = require('node:child_process')
const { mkdtempSync }      = require('node:fs')
const { rmSync }           = require('node:fs')
const { dirname }          = require('node:path')
const { join }             = require('node:path')
const { resolve }          = require('node:path')
const { after }            = require('node:test')
const { test }             = require('node:test')
const { AfterChange }      = require('@itrocks/storage-event')
const { AroundSave }       = require('@itrocks/storage-event')
const { BeforeSave }       = require('@itrocks/storage-event')
const { HasStorageEvents } = require('@itrocks/storage-event')

const compiled = mkdtempSync(join(__dirname, '.changes-'))
after(() =>
{
	assert.equal(dirname(resolve(compiled)), resolve(__dirname))
	rmSync(compiled, { force: true, recursive: true })
})

const manifest = require.resolve('typescript/package.json')
const compiler = join(dirname(manifest), require(manifest).bin.tsc)
execFileSync(process.execPath, [
	compiler,
	'--ignoreConfig',
	'--declaration',
	'--experimentalDecorators',
	'--module', 'nodenext',
	'--outDir', compiled,
	'--skipLibCheck',
	'--target', 'es2022',
	'--types', 'node',
	join(__dirname, 'changes.fixture.ts')
], { stdio: 'inherit' })

// Reflection reads the declarations emitted beside this compiled fixture.
const { ChangingRecord } = require(join(compiled, 'changes.fixture.js'))
const { DecoratorForms } = require(join(compiled, 'changes.fixture.js'))

function clone(value)
{
	if (value instanceof Date) {
		return new Date(value.getTime())
	}
	if (Array.isArray(value)) {
		return value.map(clone)
	}
	if (!value || (typeof value !== 'object')) return value
	return Object.assign(Object.create(Object.getPrototypeOf(value)),
		Object.fromEntries(Object.entries(value).map(([name, item]) => [name, clone(item)])))
}

class ChangeSource extends HasStorageEvents
{

	active = false

	failSave = false

	records = new Map()

	reads = 0

	async persist(object)
	{
		if (this.failSave) {
			throw new Error('write failed')
		}
		this.connectObject(object, object.id ?? 1)
		this.records.set(object.id, clone(object))
		return object
	}

	async read(_type, id)
	{
		this.reads ++
		return clone(this.records.get(id))
	}

	async transaction(task)
	{
		const before = new Map(this.records)
		this.active = true
		try {
			return await task()
		}
		catch (error) {
			this.records = before
			throw error
		}
		finally {
			this.active = false
		}
	}

}

test('compares persisted values with the normalised successful write', async () =>
{
	class Normalised extends ChangingRecord {}
	BeforeSave(object =>
	{
		object.text = object.text.trim()
	})(Normalised)
	const object = Object.assign(new Normalised(), { text: ' first ' })
	const source = new ChangeSource()
	await source.save(object)
	object.text = ' second '
	await source.save(object)
	assert.deepEqual(object.events[1], [{ after: 'second', before: 'first', property: 'text' }])
	assert.equal((await source.read(Normalised, object.id)).text, 'second')
})

test('dispatches method, external, function and constructor-parameter declarations once', async () =>
{
	const object = Object.assign(new DecoratorForms(), { code: 'new code' })
	const source = new ChangeSource()
	await source.save(object)
	assert.deepEqual(object.forms.sort(), ['external', 'function', 'instance', 'parameter', 'static'])
	assert.deepEqual(object.events[0], [{ after: 'new code', before: null, property: 'code' }])
})

test('dispatches property handlers only when their field changes', async () =>
{
	class Fields extends ChangingRecord {}
	const received = []
	AfterChange((_object, context) =>
	{
		received.push(context)
	})(Fields.prototype, 'text')
	const object = Object.assign(new Fields(), { text: 'first' })
	const source = new ChangeSource()
	await source.save(object)
	object.priority = { id: 8 }
	await source.save(object)
	assert.equal(received.length, 1)
	assert.equal(received[0].property, 'text')
	assert.deepEqual(received[0].changes, [{ after: 'first', before: null, property: 'text' }])
	assert.equal(received[0].source, source)
})

test('distinguishes creation from the first update of an empty field', async () =>
{
	class Item extends ChangingRecord {}
	const received = []

	AfterChange((_object, { changes, created }) =>
	{
		received.push([created, changes[0].before])
	})(Item)

	const object = Object.assign(new Item(), { text: 'first' })
	const source = new ChangeSource()

	await source.save(object)
	object.optional = 'added'
	await source.save(object)

	assert.deepEqual(received, [[true, null], [false, null]])
})

test('does not inspect stored values without a change subscription', async () =>
{
	const object = { text: 'initial' }
	const source = new ChangeSource()
	await source.save(object)
	object.text = 'updated'
	await source.save(object)
	assert.equal(source.reads, 0)
})

test('does not notify after a failed write or for unchanged and non-persistent fields', async () =>
{
	const object = Object.assign(new ChangingRecord(), { text: 'initial' })
	const source = new ChangeSource()
	await source.save(object)
	object.ephemeral = 'ignored'
	object.readonlyValue = 'not written'
	await source.save(object)
	assert.equal(object.events.length, 1)
	source.failSave = true
	object.text = 'failed'
	await assert.rejects(source.save(object), /write failed/)
	assert.equal(object.events.length, 1)
})

test('ignores empty creation values and equates missing values with null', async () =>
{
	const object = new ChangingRecord()
	const source = new ChangeSource()
	await source.save(object)
	assert.deepEqual(object.events, [])
	object.optional = null
	await source.save(object)
	assert.deepEqual(object.events, [])
})

test('normalises object references and collections to their identifiers', async () =>
{
	const object = Object.assign(new ChangingRecord(), {
		assigned: [{ id: 2, label: 'two' }],
		priority: { id: 7, label: 'seven' }
	})
	const source = new ChangeSource()
	await source.save(object)
	object.priority = { id: 7, label: 'renamed elsewhere' }
	object.assigned = [{ id: 2, label: 'same identifier' }]
	await source.save(object)
	assert.equal(object.events.length, 1)
	object.priority = undefined
	object.assigned = [{ id: 3 }, { id: 4 }]
	await source.save(object)
	assert.deepEqual(object.events[1], [
		{ after: [3, 4], before: [2], property: 'assigned' },
		{ after: null, before: 7, property: 'priority' }
	])
})

test('omits absent fields from partial updates', async () =>
{
	const object = Object.assign(new ChangingRecord(), { assigned: [{ id: 2 }], text: 'before' })
	const source = new ChangeSource()
	await source.save(object)

	const update = Object.assign(Object.create(ChangingRecord.prototype), { events: [], text: 'after' })
	source.connectObject(update, object.id)
	await source.save(update)
	assert.deepEqual(update.events, [[{ after: 'after', before: 'before', property: 'text' }]])
})

test('preserves date snapshots and compares embedded JSON content including its id', async () =>
{
	const object = Object.assign(new ChangingRecord(), {
		embedded: { id: 2, label: 'before' },
		when: new Date('2026-01-01T10:00:00Z')
	})
	const source = new ChangeSource()
	await source.save(object)
	object.when.setUTCDate(2)
	object.embedded.label = 'after'
	await source.save(object)
	assert.deepEqual(object.events[1], [
		{ after: { id: 2, label: 'after' }, before: { id: 2, label: 'before' }, property: 'embedded' },
		{ after: new Date('2026-01-02T10:00:00Z'), before: new Date('2026-01-01T10:00:00Z'), property: 'when' }
	])
})

test('runs change handlers inside the around-save transaction and rolls back handler failures', async () =>
{
	class Transactional extends ChangingRecord {}
	const source = new ChangeSource()
	const object = Object.assign(new Transactional(), { text: 'before' })
	AroundSave((_object, { save, source }) => source.transaction(save))(Transactional)
	AfterChange((_object, { source }) =>
	{
		assert.equal(source.active, true)
	})(Transactional)
	await source.save(object)
	AfterChange(() =>
	{
		throw new Error('subscriber failed')
	})(Transactional)
	object.text = 'after'
	await assert.rejects(source.save(object), /subscriber failed/)
	assert.equal((await source.read(Transactional, object.id)).text, 'before')
	assert.equal(source.active, false)
})
