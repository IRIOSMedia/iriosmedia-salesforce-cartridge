/*
 * IRIOS Media pages of Business Manager: add and remove the rows of their tables. A new row is a copy of the hidden template
 * row of its table (its fields are disabled there so the template itself is never submitted). Rows are sent in table
 * order, one value per column, and the server rebuilds them in that order.
 */
(function () {
    'use strict';

    function addRow(table) {
        var template = table.querySelector('tr[data-irios-template]');
        var row = template.cloneNode(true);
        row.removeAttribute('data-irios-template');
        row.hidden = false;
        Array.prototype.forEach.call(row.querySelectorAll('input, select'), function (field) {
            field.disabled = false;
        });
        table.querySelector('tbody').appendChild(row);
        var first = row.querySelector('input, select');
        if (first) {
            first.focus();
        }
    }

    function init(root) {
        root.addEventListener('click', function (event) {
            var add = event.target.closest('[data-irios-add]');
            if (add) {
                var table = root.querySelector('[data-irios-table="' + add.getAttribute('data-irios-add') + '"]');
                if (table) {
                    addRow(table);
                }
                return;
            }
            var remove = event.target.closest('.irios-remove');
            if (remove) {
                var tr = remove.closest('tr');
                if (tr && !tr.hasAttribute('data-irios-template')) {
                    tr.parentNode.removeChild(tr);
                }
            }
        });
    }

    var form = document.getElementById('irios-settings-form');
    if (form) {
        init(form);
    }
}());
