/*
 * IRIOS Media pages of Business Manager: the new version notice and the sensitive categories tree (below), adding
 * and removing the rows of their tables, and the tag suggested for a Display placement. A new row is a copy of the
 * hidden template row of its table (its fields are disabled there so the template itself is never submitted). Rows are sent in table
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

    /*
     * Display: the ad unit of each position is named in IRIOS Media like the position (data-ad-unit of its option),
     * with "-mobile" for the mobile one. With the Tag empty, choosing a position (or the device) fills the Tag with
     * that name. A tag typed by hand is never changed; one the page filled follows the position and the device until
     * it is edited.
     */
    function suggestedTag(row) {
        var position = row.querySelector('select[name="displayPosition"]');
        var device = row.querySelector('select[name="displayDevice"]');
        var option = position && position.options[position.selectedIndex];
        var adUnit = option ? option.getAttribute('data-ad-unit') || '' : '';
        if (!adUnit) {
            return '';
        }
        return device && device.value === 'mobile' ? adUnit + '-mobile' : adUnit;
    }

    function suggestTag(row) {
        var tag = row.querySelector('input[name="displayTag"]');
        if (!tag) {
            return;
        }
        var current = tag.value.trim();
        var filled = tag.getAttribute('data-irios-suggested');
        if (current && current !== filled) {
            return; // typed by hand
        }
        var name = suggestedTag(row);
        if (!name) {
            return;
        }
        tag.value = name;
        tag.setAttribute('data-irios-suggested', name);
    }

    function initSuggestions(root) {
        root.addEventListener('change', function (event) {
            var field = event.target;
            if (field.name !== 'displayPosition' && field.name !== 'displayDevice') {
                return;
            }
            var row = field.closest('tr');
            if (row && !row.hasAttribute('data-irios-template')) {
                suggestTag(row);
            }
        });
    }

    var form = document.getElementById('irios-settings-form');
    if (form) {
        init(form);
        initSuggestions(form);
    }

    /*
     * Sensitive categories (General → Privacy): the checkbox tree of the site catalog, rendered by the server
     * (templates/default/irios/settings/fields.isml). Folded to a one-line summary; each branch opens on its own; the
     * filter shows only the matches and the branches that lead to them. A checked category covers its whole subtree,
     * so its descendants show checked, disabled and "included" (a disabled checkbox is not submitted: only the
     * categories checked by hand are saved). data-own keeps each one's own mark, which comes back when the category
     * above it is unchecked.
     */
    var SUMMARY_NAMES = 3;

    /** The row of a category (its expand button and its checkbox), the first element of its list item. */
    function rowOf(node) {
        return node.firstElementChild;
    }

    function twistOf(node) {
        return rowOf(node).querySelector('[data-irios-twist]');
    }

    function childList(node) {
        var twist = twistOf(node);
        return twist ? document.getElementById(twist.getAttribute('aria-controls')) : null;
    }

    function childNodes(list) {
        return list ? Array.prototype.filter.call(list.children, function (li) { return li.hasAttribute('data-irios-node'); }) : [];
    }

    function expand(node, open) {
        var twist = twistOf(node);
        var list = childList(node);
        if (twist && list) {
            twist.setAttribute('aria-expanded', open ? 'true' : 'false');
            list.hidden = !open;
        }
    }

    /** Checked, disabled and "included" below every category checked by hand; each one's own mark elsewhere. */
    function applyMarks(nodes, covered) {
        nodes.forEach(function (node) {
            var input = rowOf(node).querySelector('input[type="checkbox"]');
            var own = input.getAttribute('data-own') === 'true';
            input.disabled = covered;
            input.checked = covered || own;
            rowOf(node).querySelector('[data-irios-included]').hidden = !covered;
            applyMarks(childNodes(childList(node)), covered || own);
        });
    }

    function summary(tree) {
        var labels = Array.prototype.filter.call(tree.querySelectorAll('input[type="checkbox"]'), function (input) {
            return input.checked && !input.disabled;
        }).map(function (input) { return input.getAttribute('data-path') || input.value; });
        tree.querySelector('[data-irios-tree-summary]').textContent = labels.length
            ? labels.length + (labels.length === 1 ? ' category' : ' categories') + ' marked: '
                + labels.slice(0, SUMMARY_NAMES).join(', ') + (labels.length > SUMMARY_NAMES ? '…' : '')
            : 'No sensitive categories';
    }

    function showAll(nodes) {
        nodes.forEach(function (node) {
            node.hidden = false;
            showAll(childNodes(childList(node)));
        });
    }

    /** Shows the categories whose name or ID contains the query and the branches leading to them; true if any. */
    function filterNodes(nodes, query) {
        var any = false;
        nodes.forEach(function (node) {
            var children = childNodes(childList(node));
            var below = filterNodes(children, query);
            var self = (node.getAttribute('data-name') + ' ' + node.getAttribute('data-id')).toLowerCase().indexOf(query) !== -1;
            if (self && !below) {
                // A match with no match below: closed, with its whole branch there to open
                showAll(children);
            }
            node.hidden = !self && !below;
            expand(node, below);
            any = any || self || below;
        });
        return any;
    }

    function initTree(tree) {
        var toggle = tree.querySelector('[data-irios-tree-toggle]');
        var panel = tree.querySelector('[data-irios-tree-panel]');
        var filter = tree.querySelector('[data-irios-tree-filter]');
        var noMatch = tree.querySelector('[data-irios-tree-nomatch]');
        var top = childNodes(tree.querySelector('.irios-tree-list'));
        var before = null;

        toggle.addEventListener('click', function () {
            var open = panel.hidden;
            panel.hidden = !open;
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            toggle.textContent = open ? 'Hide categories' : 'Show categories';
        });

        tree.addEventListener('click', function (event) {
            var twist = event.target.closest('[data-irios-twist]');
            if (twist) {
                expand(twist.closest('[data-irios-node]'), twist.getAttribute('aria-expanded') !== 'true');
            }
        });

        tree.addEventListener('change', function (event) {
            var input = event.target;
            if (input.type !== 'checkbox') {
                return;
            }
            if (input.hasAttribute('data-own')) {
                input.setAttribute('data-own', input.checked ? 'true' : 'false');
                applyMarks(top, false);
            }
            summary(tree);
        });

        if (!filter) {
            return;
        }
        // Enter in the filter must not submit the settings
        filter.addEventListener('keydown', function (event) {
            if (event.key === 'Enter') {
                event.preventDefault();
            }
        });
        filter.addEventListener('input', function () {
            var query = filter.value.trim().toLowerCase();
            var twists = Array.prototype.slice.call(tree.querySelectorAll('[data-irios-twist]'));
            if (!query) {
                // Everything back, with the branches that were open before filtering
                showAll(top);
                if (before) {
                    twists.forEach(function (twist, i) { expand(twist.closest('[data-irios-node]'), before[i]); });
                }
                before = null;
                noMatch.hidden = true;
                return;
            }
            if (!before) {
                before = twists.map(function (twist) { return twist.getAttribute('aria-expanded') === 'true'; });
            }
            noMatch.hidden = filterNodes(top, query);
        });
    }

    Array.prototype.forEach.call(document.querySelectorAll('[data-irios-tree]'), initTree);

    /*
     * New version notice: the latest release of the cartridge on GitHub, asked by the browser (no Service to set up in
     * Business Manager, and the page does not wait for it) at most once every 12 hours per browser. The request carries
     * nothing about the store: no referrer, no cookies. Off with General → "Tell me about new versions".
     */
    var CHECK_EVERY = 12 * 3600 * 1000;

    /** The numbers of an x.y.z version (a leading "v" is ignored), or null. */
    function parse(version) {
        var match = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(String(version || '').trim());
        return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
    }

    /** Whether `latest` is a newer x.y.z version than `installed`; anything else never is. */
    function newer(latest, installed) {
        var a = parse(latest);
        var b = parse(installed);
        if (!a || !b) {
            return false;
        }
        for (var i = 0; i < 3; i += 1) {
            if (a[i] !== b[i]) {
                return a[i] > b[i];
            }
        }
        return false;
    }

    function stored(key) {
        try {
            var value = JSON.parse(window.localStorage.getItem(key));
            return value && typeof value.at === 'number' && Date.now() - value.at < CHECK_EVERY ? value : null;
        } catch (e) {
            return null;
        }
    }

    function store(key, value) {
        try {
            window.localStorage.setItem(key, JSON.stringify(value));
        } catch (e) {
            // Private window or storage blocked: it is asked again next time
        }
    }

    function show(box, release, installed, repository) {
        if (!release || !newer(release.tag, installed)) {
            return;
        }
        // Only a link to this repository's releases, whatever the answer says
        var releases = 'https://github.com/' + repository + '/releases';
        var url = typeof release.url === 'string' && release.url.indexOf(releases + '/') === 0 ? release.url : releases;
        box.textContent = 'IRIOS Media ' + String(release.tag).replace(/^v/, '') + ' is available (installed: '
            + installed + '). ';
        var link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'What is new and how to update';
        box.appendChild(link);
        box.hidden = false;
    }

    function checkUpdates(box) {
        if (!box || box.getAttribute('data-check') !== 'true' || typeof window.fetch !== 'function') {
            return;
        }
        var installed = box.getAttribute('data-version');
        var repository = box.getAttribute('data-repository');
        if (!parse(installed) || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository || '')) {
            return;
        }
        var key = 'irios-latest-release:' + repository;
        var known = stored(key);
        if (known) {
            show(box, known, installed, repository);
            return;
        }
        window.fetch('https://api.github.com/repos/' + repository + '/releases/latest', {
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            headers: { Accept: 'application/vnd.github+json' }
        }).then(function (response) {
            return response.ok ? response.json() : null;
        }).then(function (latest) {
            // A failure is remembered too, so GitHub is not asked on every page while it is down
            var release = { tag: latest && latest.tag_name ? String(latest.tag_name) : null, url: latest && latest.html_url, at: Date.now() };
            store(key, release);
            show(box, release, installed, repository);
        }).catch(function () {
            store(key, { tag: null, at: Date.now() });
        });
    }

    checkUpdates(document.getElementById('irios-update'));
}());
