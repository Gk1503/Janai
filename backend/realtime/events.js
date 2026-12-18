// What each business event looks like on the live feed: who hears it, which screens refresh, and the
// short text shown in the feed and in push notifications. Text never includes a phone number, email or
// street address: only what everyone in the audience can already see in their own lists.
import { DELIVERY_ELIGIBLE_STATUSES, ORDER_TYPE_PERMISSIONS } from '../config/permissions.js';
import { orderReference } from '../utils/orderNotifications.js';

const idOf = (value) => (value && typeof value === 'object' ? (value._id ?? value.id ?? null) : value) ?? null;
const nameOf = (person) => `${person?.firstName || ''} ${person?.lastName || ''}`.trim() || person?.adminId || '';
const rupees = (amount) => `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const shortDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';
};
const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const join = (...parts) => parts.filter(Boolean).join(' · ');

const orderTypeOf = (order) => order?.orderType || 'normal';
const isDeliveryType = (order) => ['normal', 'preorder'].includes(orderTypeOf(order));
const ordersPath = (order) => (orderTypeOf(order) === 'preorder' ? '/admin/pre-orders' : '/admin/orders');
const ref = (order) => `#${orderReference(order)}`;
const itemCount = (order) => (Array.isArray(order?.items) ? order.items.length : 0);

// Who may hear about an order: holders of its type's view permission, plus delivery staff once the
// order is in (or has just left) the delivery stage they can see.
function orderAudience(order, ...statuses) {
  const audience = [ORDER_TYPE_PERMISSIONS[orderTypeOf(order)]?.view || 'orders:view'];
  if (isDeliveryType(order) && statuses.some((status) => DELIVERY_ELIGIBLE_STATUSES.includes(status))) audience.push('delivery:view');
  return audience;
}

export function orderPlacedEvent(order) {
  const preorder = orderTypeOf(order) === 'preorder';
  const items = itemCount(order);
  return {
    topics: ['orders'],
    audience: orderAudience(order, order.orderStatus),
    users: [order.user],
    activity: {
      type: preorder ? 'preorder.placed' : 'order.placed',
      title: preorder ? 'New pre-order' : 'New order',
      message: join(ref(order), rupees(order.totalAmount), `${items} item${items === 1 ? '' : 's'}`, order.deliveryAddress?.recipient, preorder ? `for ${shortDate(order.deliveryDate)}` : ''),
      path: ordersPath(order),
      ref: { kind: 'order', id: order._id },
      notify: 'audience',
    },
  };
}

const STATUS_TITLES = {
  confirmed: 'Order confirmed',
  preparing: 'Order ready for delivery',
  out_for_delivery: 'Out for delivery',
  delivered: 'Order delivered',
  cancelled: 'Order cancelled',
};

export function orderStatusEvent(order, actor, previousStatus) {
  const status = order.orderStatus;
  const preorder = orderTypeOf(order) === 'preorder';
  const title = STATUS_TITLES[status] || 'Order updated';
  return {
    topics: isDeliveryType(order) ? ['orders', 'delivery'] : ['orders'],
    audience: orderAudience(order, status, previousStatus),
    users: [order.user, order.assignedDeliveryStaff],
    activity: {
      type: `order.${status}`,
      title: preorder ? title.replace('Order', 'Pre-order') : title,
      message: join(ref(order), rupees(order.totalAmount), nameOf(actor) && `by ${nameOf(actor)}`),
      path: ordersPath(order),
      ref: { kind: 'order', id: order._id },
      notify: false,
    },
  };
}

export function preOrderCancelledByCustomerEvent(order) {
  return {
    topics: ['orders'],
    audience: orderAudience(order, order.orderStatus),
    users: [order.user],
    activity: {
      type: 'preorder.cancelled_by_customer',
      title: 'Pre-order cancelled by customer',
      message: join(ref(order), rupees(order.totalAmount), order.deliveryAddress?.recipient),
      path: '/admin/pre-orders',
      ref: { kind: 'order', id: order._id },
      notify: 'audience',
    },
  };
}

// The new rider gets an alert of their own; everyone else with delivery access just sees the change.
export function deliveryAssignedEvent(order, actor, assignee) {
  const area = [order.deliveryAddress?.city, order.deliveryAddress?.postalCode].filter(Boolean).join(' ');
  return {
    topics: ['orders', 'delivery'],
    audience: ['delivery:view'],
    users: [assignee],
    activity: assignee ? {
      type: 'delivery.assigned',
      title: 'Delivery assigned',
      message: join(ref(order), `to ${nameOf(assignee)}`, area, order.preferredTimeSlot),
      path: '/admin/delivery',
      ref: { kind: 'order', id: order._id },
      recipients: [assignee],
      notify: 'recipients',
    } : {
      type: 'delivery.unassigned',
      title: 'Delivery unassigned',
      message: join(ref(order), nameOf(actor) && `by ${nameOf(actor)}`),
      path: '/admin/delivery',
      ref: { kind: 'order', id: order._id },
      notify: false,
    },
  };
}

export function bulkRequestedEvent(request) {
  return {
    topics: ['bulk'],
    audience: ['bulk:view'],
    users: [request.user],
    activity: {
      type: 'bulk.requested',
      title: 'New bulk order request',
      message: join(clip(`${request.name}${request.organization ? ` (${request.organization})` : ''}`, 80), request.orderType, `needed ${shortDate(request.requiredDate)}`),
      path: '/admin/bulk-orders/requests',
      ref: { kind: 'bulk', id: request._id },
      notify: 'audience',
    },
  };
}

export function bulkStatusEvent(request, actor, { byCustomer = false } = {}) {
  return {
    topics: ['bulk'],
    audience: ['bulk:view'],
    users: [request.user],
    activity: {
      type: byCustomer ? 'bulk.cancelled_by_customer' : `bulk.${String(request.status).toLowerCase()}`,
      title: byCustomer ? 'Bulk request cancelled by customer' : `Bulk request ${String(request.status).toLowerCase()}`,
      message: join(clip(request.name || '', 60), !byCustomer && nameOf(actor) && `by ${nameOf(actor)}`),
      path: '/admin/bulk-orders',
      ref: { kind: 'bulk', id: request._id },
      notify: byCustomer ? 'audience' : false,
    },
  };
}

export function contactReceivedEvent(message) {
  return {
    topics: ['contact'],
    audience: ['contact:view'],
    activity: {
      type: 'contact.received',
      title: 'New contact message',
      message: clip(join(message.name, message.subject), 140),
      path: '',
      ref: { kind: 'contact', id: message._id },
      notify: 'audience',
    },
  };
}

export function customerRegisteredEvent(user) {
  return {
    topics: ['customers'],
    audience: ['customers:view'],
    activity: {
      type: 'customer.registered',
      title: 'New customer',
      message: nameOf(user),
      path: `/admin/customers/${idOf(user)}`,
      ref: { kind: 'customer', id: idOf(user) },
      notify: false,
    },
  };
}
