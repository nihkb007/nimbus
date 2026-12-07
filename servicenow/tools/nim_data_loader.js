// Nimbus data move loader (docs/19-prod-readiness.md, 4.4). A background script: the owner runs it on Prod in
// System Definition > Scripts - Background, after the Nimbus update set is committed. The builder
// (servicenow/tools/nim_build_datamove.js) puts the package where PKG is; this file alone does nothing.
//
// DRY_RUN true (the default): reads only and reports, for every record, Present, Would insert, or a conflict.
// DRY_RUN false: inserts every missing record with the sys_id it has on dev, so references between them hold.
// It never updates or deletes a record that is already there (a present record is reported, never changed),
// and it sets the default sequence setting only when that setting is empty.
// Approved task sequence versions arrive as Awaiting Approval with no current version (decision D3): an admin
// approves each one on Prod (Task Sequences, the sequence, Approve), which also makes it the current version.
var DRY_RUN = true;
// Optional groups (owner decisions D5 and D6); false leaves them out.
var INCLUDE = { wipe: false, w10entra: false };

var PKG = null; /*NIMBUS_PACKAGE*/

(function (pkg) {
    if (!pkg || !pkg.records) { gs.print('Nimbus data loader: no package in this script. Use the built file from dist.'); return; }
    var lines = [];
    var n = { present: 0, differs: 0, insert: 0, inserted: 0, conflict: 0, skipped: 0, failed: 0 };
    function say(s) { lines.push(s); }
    function ids() { var o = {}; for (var i = 0; i < pkg.records.length; i++) o[pkg.records[i].sys_id] = true; return o; }
    var inPkg = ids();
    say('Nimbus data package ' + pkg.version + ' (built ' + pkg.built + '), ' + pkg.records.length + ' records. ' +
        (DRY_RUN ? 'DRY RUN: nothing is written.' : 'WRITE MODE: missing records are inserted.'));
    var tablesOk = {};
    for (var i = 0; i < pkg.records.length; i++) {
        var r = pkg.records[i];
        var label = r.table + ' ' + r.sys_id + ' (' + r.label + ')';
        if (r.group && !INCLUDE[r.group]) { n.skipped++; say('Left out (optional group ' + r.group + '): ' + label); continue; }
        if (tablesOk[r.table] === undefined) tablesOk[r.table] = new GlideRecord(r.table).isValid();
        if (!tablesOk[r.table]) { n.failed++; say('FAILED, table missing (commit the update set first): ' + label); continue; }
        var gr = new GlideRecord(r.table);
        if (gr.get(r.sys_id)) {
            var diff = [];
            for (var f in r.fields) {
                if (!r.fields.hasOwnProperty(f) || (r.prod_only && r.prod_only[f] !== undefined)) continue;
                if (String(gr.getValue(f) || '') !== String(r.fields[f] || '')) diff.push(f);
            }
            if (diff.length) { n.differs++; say('Present, left as is (differs in ' + diff.join(', ') + '): ' + label); }
            else { n.present++; say('Present: ' + label); }
            continue;
        }
        if (r.natural && r.natural.length) {
            var q = new GlideRecord(r.table);
            for (var k = 0; k < r.natural.length; k++) q.addQuery(r.natural[k], r.fields[r.natural[k]]);
            q.query();
            if (q.next()) { n.conflict++; say('CONFLICT, the same ' + r.natural.join(' and ') + ' exists as ' + q.getUniqueValue() + ', not inserted: ' + label); continue; }
        }
        var vals = {};
        for (var f2 in r.fields) if (r.fields.hasOwnProperty(f2)) vals[f2] = r.fields[f2];
        if (r.prod_only) for (var p in r.prod_only) if (r.prod_only.hasOwnProperty(p)) vals[p] = r.prod_only[p];
        var notes = [];
        if (r.refs) {
            for (var rf in r.refs) {
                if (!r.refs.hasOwnProperty(rf) || !vals[rf]) continue;
                var target = new GlideRecord(r.refs[rf]);
                if (!inPkg[vals[rf]] && !(target.isValid() && target.get(vals[rf]))) { notes.push(rf + ' cleared (not on this instance)'); vals[rf] = ''; }
            }
        }
        if (DRY_RUN) { n.insert++; say('Would insert: ' + label + (notes.length ? ' [' + notes.join('; ') + ']' : '')); continue; }
        var ins = new GlideRecord(r.table);
        ins.initialize();
        ins.setNewGuidValue(r.sys_id);
        for (var f3 in vals) if (vals.hasOwnProperty(f3)) ins.setValue(f3, vals[f3]);
        ins.setWorkflow(false);
        var got = ins.insert();
        if (String(got) === r.sys_id) { n.inserted++; say('Inserted: ' + label + (notes.length ? ' [' + notes.join('; ') + ']' : '')); }
        else { n.failed++; say('FAILED to insert: ' + label); }
    }
    for (var s = 0; s < (pkg.settings || []).length; s++) {
        var st = pkg.settings[s];
        var sg = new GlideRecord('u_intune_img_setting');
        sg.addQuery('u_name', st.name);
        sg.query();
        if (!sg.next()) { n.failed++; say('FAILED, setting row missing (commit the update set first): ' + st.name); continue; }
        var cur = String(sg.getValue('u_value') || '');
        if (cur === st.value) { n.present++; say('Present: setting ' + st.name + ' already ' + st.value); continue; }
        if (cur) { n.differs++; say('Setting ' + st.name + ' has another value, left as is: ' + cur); continue; }
        if (DRY_RUN) { n.insert++; say('Would set: ' + st.name + ' = ' + st.value); continue; }
        sg.setValue('u_value', st.value);
        sg.update();
        n.inserted++;
        say('Set: ' + st.name + ' = ' + st.value);
    }
    say('Summary: present ' + n.present + ', present but different ' + n.differs + ', ' + (DRY_RUN ? 'would insert ' + n.insert : 'inserted ' + n.inserted) +
        ', conflicts ' + n.conflict + ', left out ' + n.skipped + ', failed ' + n.failed + '.');
    if (!DRY_RUN && n.inserted) say('Next: approve each task sequence version on Prod (Task Sequences), then check the menu lists them.');
    gs.print(lines.join('\n'));
})(PKG);
