/*
 * IRIOS Media pages of Business Manager: the new version notice (below) and adding and removing the rows of their tables. A new row is a copy of the hidden template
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
