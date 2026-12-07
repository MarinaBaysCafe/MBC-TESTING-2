/* Copyright (c) 2026 Marina Bay's Cafe. All rights reserved. */
/* Sample data for the tests. The real starting files (menu-default.js, inventory-default.js, pos-config.js) are empty on purpose,
   so the tests bring their own menu, stock and payment methods. Test tool only. */
function clone(x) { return JSON.parse(JSON.stringify(x)); }
var MENU = {
  categories: [
    { id: 'c1', name: 'Coffee', group: 'Drinks', note: '' },
    { id: 'c2', name: 'Pastry', group: 'Food', note: '' }
  ],
  items: [
    { id: 'i1', cat: 'c1', name: 'Latte', options: [{ label: '16 oz', price: 120 }, { label: '22 oz', price: 140 }] },
    { id: 'i2', cat: 'c1', name: 'Mocha', options: [{ label: 'Regular', price: 130 }] },
    { id: 'i3', cat: 'c2', name: 'Croissant', options: [{ label: 'Regular', price: 85 }] }
  ],
  addonGroups: [{ id: 'g1', name: 'Extras', cats: ['c1'], items: [{ name: 'Extra shot', price: 30 }] }]
};
var INVENTORY = {
  layout: 2, countedOn: '',
  items: [
    { id: 'inv1', name: 'Milk', unit: 'L', group: 'Bar', qty: 10, updated: '2026-01-01' },
    { id: 'inv2', name: 'Beans', unit: 'kg', group: 'Bar', qty: 5, updated: '2026-01-01' },
    { id: 'inv3', name: 'Flour', unit: 'kg', group: 'Stockroom', qty: 8, updated: '2026-01-01' }
  ]
};
var CONFIG = {
  methods: [{ id: 'cash', name: 'Cash', cash: true }, { id: 'ewallet', name: 'E-wallet' }],
  discounts: [{ id: 'pwd', name: 'PWD', pct: 20 }, { id: 'senior', name: 'Senior Citizen', pct: 20 }, { id: 'employee', name: 'Employee', pct: 10 }],
  units: ['pcs', 'kg', 'L'],
  tags: { ask: true, beeper: [1,2,3,4,5,6,7,8,9,10,11,12], table: [1,2,3,4,5,6,7,8,9,10,11,12] }
};
module.exports = { menu: function () { return clone(MENU); }, inventory: function () { return clone(INVENTORY); }, config: function () { return clone(CONFIG); } };
