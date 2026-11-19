'use strict';

var expect = require('chai').expect;
var fs = require('fs');
var path = require('path');

/**
 * Page Designer drops a component whose definition does not follow its schema, without any error in the editor: the
 * component is simply not in the list. These are the rules of its schema that a definition has broken before.
 */
var DIR = path.join(__dirname, '../../cartridges/int_irios/cartridge/experience/components');

function definitions() {
    var found = [];
    fs.readdirSync(DIR).forEach(function (group) {
        fs.readdirSync(path.join(DIR, group)).filter(function (f) { return /\.json$/.test(f); }).forEach(function (f) {
            found.push({ file: group + '/' + f, json: JSON.parse(fs.readFileSync(path.join(DIR, group, f), 'utf8')) });
        });
    });
    return found;
}

describe('Page Designer component definitions', function () {
    it('there is at least the IRIOS Display, with its script next to it', function () {
        var all = definitions();
        expect(all.map(function (d) { return d.file; })).to.include('irios/display.json');
        all.forEach(function (d) {
            expect(fs.existsSync(path.join(DIR, d.file.replace(/\.json$/, '.js'))), d.file).to.equal(true);
        });
    });

    it('attributes follow the Page Designer schema: its own types, and an enum is a list of non-empty strings', function () {
        // attributedefinition.json of the B2C Commerce Page Designer JSON schemas
        var TYPES = ['string', 'text', 'markup', 'integer', 'boolean', 'product', 'category', 'file', 'page', 'image', 'url',
            'enum', 'custom', 'cms_record'];
        definitions().forEach(function (d) {
            expect(d.json.group, d.file).to.be.a('string');
            expect(d.json.region_definitions, d.file).to.be.an('array');
            (d.json.attribute_definition_groups || []).forEach(function (group) {
                group.attribute_definitions.forEach(function (attribute) {
                    var where = d.file + ' ' + attribute.id;
                    expect(TYPES, where).to.include(attribute.type);
                    if (attribute.type === 'enum') {
                        expect(attribute.values, where).to.be.an('array').that.is.not.empty;
                        attribute.values.forEach(function (v) {
                            expect(v, where).to.be.a('string').and.not.equal('');
                        });
                    }
                });
            });
        });
    });
});
