import { constructorOf }     from '@itrocks/class-type'
import { isType }            from '@itrocks/class-type'
import type { ObjectOrType } from '@itrocks/class-type'
import type { Type }         from '@itrocks/class-type'
import { typeOf }            from '@itrocks/class-type'
import { decorate }          from '@itrocks/decorator/class'
import { ownDecoratorOf }    from '@itrocks/decorator/class'
import { parameterProperty } from '@itrocks/decorator/property'

type Callback  = (...args: any[]) => unknown
type Decorator = (target: object, member?: Member, descriptorOrIndex?: PropertyDescriptor | number) => void
type Event     = 'afterChange' | 'afterDelete' | 'aroundDelete' | 'aroundSave' | 'beforeSave'
type Handler   = Member | Callback | readonly [owner: object, method: Member]
type Member    = string | symbol

interface Declaration
{
	handler:   Member | Callback
	owner?:    object
	property?: Member
}

const metadata = {
	afterChange:  Symbol('afterChange'),
	afterDelete:  Symbol('afterDelete'),
	aroundDelete: Symbol('aroundDelete'),
	aroundSave:   Symbol('aroundSave'),
	beforeSave:   Symbol('beforeSave')
}

function addDeclaration(event: Event, target: object, declaration: Declaration)
{
	const type = constructorOf(target)
	const name = metadata[event]
	const own  = ownDecoratorOf<readonly Declaration[]>(type, name, [])
	if (contains(own, declaration)) return

	decorate(name, [...own, declaration])(type)
}

export function AfterChange(target: object, method: Member, descriptor: PropertyDescriptor): void
export function AfterChange(): Decorator
export function AfterChange(handler: Handler): Decorator
export function AfterChange(owner: object, method: Member): Decorator
export function AfterChange(handler?: Handler | object, method?: Member, descriptor?: PropertyDescriptor)
{
	return eventDecorator('afterChange', handler, method, descriptor)
}

export function AfterDelete(target: object, method: Member, descriptor: PropertyDescriptor): void
export function AfterDelete(): Decorator
export function AfterDelete(handler: Handler): Decorator
export function AfterDelete(owner: object, method: Member): Decorator
export function AfterDelete(handler?: Handler | object, method?: Member, descriptor?: PropertyDescriptor)
{
	return eventDecorator('afterDelete', handler, method, descriptor)
}

export function AroundDelete(target: object, method: Member, descriptor: PropertyDescriptor): void
export function AroundDelete(): Decorator
export function AroundDelete(handler: Handler): Decorator
export function AroundDelete(owner: object, method: Member): Decorator
export function AroundDelete(handler?: Handler | object, method?: Member, descriptor?: PropertyDescriptor)
{
	return eventDecorator('aroundDelete', handler, method, descriptor)
}

export function AroundSave(target: object, method: Member, descriptor: PropertyDescriptor): void
export function AroundSave(): Decorator
export function AroundSave(handler: Handler): Decorator
export function AroundSave(owner: object, method: Member): Decorator
export function AroundSave(handler?: Handler | object, method?: Member, descriptor?: PropertyDescriptor)
{
	return eventDecorator('aroundSave', handler, method, descriptor)
}

export function BeforeSave(target: object, method: Member, descriptor: PropertyDescriptor): void
export function BeforeSave(): Decorator
export function BeforeSave(handler: Handler): Decorator
export function BeforeSave(owner: object, method: Member): Decorator
export function BeforeSave(handler?: Handler | object, method?: Member, descriptor?: PropertyDescriptor)
{
	return eventDecorator('beforeSave', handler, method, descriptor)
}

function constructorProperty(target: object, member: Member | undefined, index: number)
{
	if (member !== undefined) {
		throw new TypeError('Only constructor parameter properties can declare a storage event')
	}

	const [, name] = parameterProperty(target, undefined, index)
	if (!name) {
		throw new TypeError('Cannot resolve the constructor property for a storage event')
	}

	return name
}

function contains(declarations: readonly Declaration[], { handler, owner, property }: Declaration)
{
	return declarations.some(event => (
		(event.handler === handler) && (event.owner === owner) && (event.property === property)
	))
}

export function declarationsOf(type: Type, event: Event): readonly Declaration[]
{
	const parent    = Object.getPrototypeOf(type) as Type
	const own       = ownDecoratorOf<readonly Declaration[]>(type, metadata[event], [])
	const inherited = parent?.prototype
		? declarationsOf(parent, event)
		: []

	return inherited.length
		? [...inherited, ...own.filter(declaration => !contains(inherited, declaration))]
		: own
}

function eventDecorator(event: Event, handler?: Handler | object, method?: Member, descriptor?: PropertyDescriptor)
{
	if (descriptor && ((typeof handler === 'object') || (typeof handler === 'function'))) {
		addDeclaration(event, handler, handlerOf(handler, method, descriptor))
		return
	}

	return (target: object, member?: Member, descriptorOrIndex?: PropertyDescriptor | number) => {
		if (handler === undefined) {
			addDeclaration(event, target, handlerOf(target, member, descriptorOrIndex))
			return
		}

		const property = (typeof descriptorOrIndex === 'number')
			? constructorProperty(target, member, descriptorOrIndex)
			: member

		if (method !== undefined) {
			addDeclaration(event, target, { handler: method, owner: handler as object, property })
		}
		else if (Array.isArray(handler)) {
			const [owner, staticMethod] = handler
			addDeclaration(event, target, { handler: staticMethod, owner, property })
		}
		else if ((typeof handler === 'string') || (typeof handler === 'symbol') || (typeof handler === 'function')) {
			addDeclaration(event, target, { handler: handler as Member | Callback, property })
		}
		else {
			throw new TypeError('A storage event requires a method name or a function')
		}
	}
}

function handlerOf(target: object, member?: Member, descriptor?: PropertyDescriptor | number): Declaration
{
	if ((member === undefined) || (typeof descriptor !== 'object') || (typeof descriptor.value !== 'function')) {
		throw new TypeError('A storage event without a handler must decorate a method')
	}

	return isType(target)
		? { handler: member, owner: target }
		: { handler: member }
}

export function hasStorageEvent(target: ObjectOrType, event: Event)
{
	return declarationsOf(typeOf(target), event).length > 0
}

export async function invoke<C extends object>(declaration: Declaration, object: object, context: C)
{
	const { handler, owner, property } = declaration
	const event = (property === undefined)
		? context
		: { ...context, property }
	if (typeof handler === 'function') {
		return handler(object, event)
	}

	const receiver = owner ?? object
	const callback = Reflect.get(receiver, handler)
	if (typeof callback !== 'function') {
		throw new TypeError(`Unknown storage event method ${String(handler)}`)
	}

	return owner
		? callback.call(owner, object, event)
		: callback.call(object, event)
}
