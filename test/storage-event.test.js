const { DataSource }        = require('@itrocks/storage')
const { AfterDelete }       = require('@itrocks/storage-event')
const { AroundDelete }      = require('@itrocks/storage-event')
const { AroundSave }        = require('@itrocks/storage-event')
const { BeforeSave }        = require('@itrocks/storage-event')
const { hasStorageEvent }   = require('@itrocks/storage-event')
const { withStorageEvents } = require('@itrocks/storage-event')
const assert                = require('node:assert/strict')
const { execFileSync }      = require('node:child_process')
const { mkdtempSync }       = require('node:fs')
const { rmSync }            = require('node:fs')
const { dirname }           = require('node:path')
const { join }              = require('node:path')
const { after }             = require('node:test')
const { test }              = require('node:test')

const compiled = mkdtempSync(join(__dirname, '.compiled-'))
after(() => rmSync(compiled, { force: true, recursive: true }))

const typescriptManifest = require.resolve('typescript/package.json')
const tsc                = join(dirname(typescriptManifest), require(typescriptManifest).bin.tsc)
const compilerArgs       = [
	tsc,
	'--noEmit',
	'false',
	'--outDir',
	compiled,
	'--project',
	join(__dirname, 'tsconfig.json')
]

execFileSync(process.execPath, compilerArgs, { stdio: 'inherit' })

const { Document } = require(join(compiled, 'declarations.js'))

class MemorySource extends DataSource
{

	async delete(object)
	{
		object.calls.push('delete')
		if (object.failDelete) {
			throw new Error('delete failed')
		}

		return this.disconnectObject(object)
	}

	async save(object)
	{
		object.calls.push('save')
		if (object.failSave) {
			throw new Error('save failed')
		}

		return this.connectObject(object, 123)
	}

}

const Source = withStorageEvents(MemorySource)

test('around handlers wrap the write and return its result', async () => {
	class Item
	{
		calls = []
	}

	AroundSave(async (item, { save }) => {
		item.calls.push('before save')
		const saved = await save()
		item.calls.push('after save')
		return saved
	})(Item)
	AroundDelete(async (item, { delete: remove, id, key }) => {
		assert.equal(id, 123)
		assert.equal(key, 'id')
		item.calls.push('before delete')
		const removed = await remove()
		item.calls.push('after delete')
		return removed
	})(Item)

	const item   = new Item()
	const source = new Source()
	assert.equal(await source.save(item), item)
	assert.equal(await source.delete(item), item)
	assert.deepEqual(item.calls, ['before save', 'save', 'after save', 'before delete', 'delete', 'after delete'])
})

test('dispatches every decorator form around concrete adapter methods', async () => {
	const document = new Document()
	const source   = new Source()

	assert.equal(await source.save(document), document)
	assert.equal(await source.delete(document), document)
	assert.equal(Object.hasOwn(document, 'id'), false)

	const deleteIndex = document.calls.indexOf('delete')
	const writeIndex  = document.calls.indexOf('save')

	assert.deepEqual(document.calls.slice(0, writeIndex).sort(), [
		'ExternalHooks:before',
		'before:code',
		'before:method',
		'before:named',
		'before:title'
	])
	assert.deepEqual(document.calls.slice(writeIndex + 1, deleteIndex), ['saved:123'])
	assert.deepEqual(document.calls.slice(deleteIndex + 1).sort(), [
		'Document:after-method:123',
		'ExternalHooks:after:123',
		'after:code:123',
		'after:method:123',
		'after:named:123',
		'after:title:123'
	])
})

test('does not run successful-operation callbacks when saving or deleting fails', async () => {
	const document = new Document()
	const source   = new Source()

	document.failDelete = true
	document.failSave   = true

	await assert.rejects(source.save(document), /save failed/)
	document.id = 456
	await assert.rejects(source.delete(document), /delete failed/)
	assert.deepEqual(document.calls.slice(-2), ['save', 'delete'])
})

test('leaves operations on objects without storage events to the adapter', async () => {
	const document = { calls: [] }
	const source   = new Source()

	assert.equal(hasStorageEvent(Object, 'beforeSave'), false)
	assert.equal(await source.save(document), document)
	assert.equal(await source.delete(document), document)
	assert.deepEqual(document.calls, ['save', 'delete'])
})

test('uses inherited registrations in order without leaking to siblings', async () => {
	class Parent
	{

		calls = []

	}

	class Child extends Parent
	{}

	class Sibling extends Parent
	{}

	BeforeSave(object => { object.calls.push('parent 1') })(Parent)
	BeforeSave(object => { object.calls.push('parent 2') })(Parent)
	BeforeSave(object => { object.calls.push('child') })(Child)
	AfterDelete(object => { object.calls.push('deleted child') })(Child)

	assert.equal(hasStorageEvent(Child, 'beforeSave'), true)
	assert.equal(hasStorageEvent(Sibling, 'afterDelete'), false)
	for (const object of [new Child(), new Child(), new Sibling()]) {
		const source = new Source()
		await source.save(object)
		await source.delete(object)

		const expected = (object instanceof Child)
			? ['parent 1', 'parent 2', 'child', 'save', 'delete', 'deleted child']
			: ['parent 1', 'parent 2', 'save', 'delete']
		assert.deepEqual(object.calls, expected)
	}
})
