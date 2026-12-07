// Nimbus, DEV ONLY: move EVERY Nimbus customer update out of a colleague's update set.
//
// The shared deploy account's current update set on dev was "20260930-gt-correctProductCodeDupeCheck"
// (owned by a5006, In progress), so Nimbus records pushed through the API were recorded there:
// tables, dictionary, labels, choices, business rules, Script Includes, roles, the REST API and its
// resources, and the job number. If that set were promoted, Nimbus would travel with it. This moves
// only Nimbus's own rows into "Nimbus ACLs (dev only, never move to TEST or Prod)", which already
// holds the ACLs. IntuneSync and everyone else's rows are left exactly where they are.
//
// Run in Scripts - Background on exampledev. Updates only, deletes nothing, safe to run twice.
(function () {
    if (gs.getProperty('instance_name') !== 'exampledev') {
        gs.print('STOP: this script is for dev (exampledev) only. Nothing was changed.');
        return;
    }
    var FROM = '20260930-gt-correctProductCodeDupeCheck';
    var TO = 'Nimbus ACLs (dev only, never move to TEST or Prod)';

    var to = new GlideRecord('sys_update_set');
    if (!to.get('name', TO)) { gs.print('STOP: the target set "' + TO + '" does not exist. Nothing was changed.'); return; }
    var toId = to.getUniqueValue();

    // The Nimbus REST API and its resources, by sys_id, so only Nimbus resources match.
    var nimbusApi = {};
    var api = new GlideRecord('sys_ws_definition');
    api.addQuery('service_id', 'nimbus');
    api.query();
    while (api.next()) nimbusApi[api.getUniqueValue()] = true;
    var nimbusOps = {};
    var op = new GlideRecord('sys_ws_operation');
    op.addQuery('web_service_definition', 'IN', Object.keys(nimbusApi).join(','));
    op.query();
    while (op.next()) nimbusOps[op.getUniqueValue()] = true;

    function isNimbus(x) {
        var name = String(x.getValue('name') || '');
        var target = String(x.getValue('target_name') || '');
        var hay = name + ' ' + target;
        if (/u_intune_img|x_intune_imaging|IntuneImaging|^Nimbus|\bNimbus:|nimbus\./.test(hay)) return true;
        var m = name.match(/^(sys_ws_definition|sys_ws_operation)_([0-9a-f]{32})$/);
        if (m) return m[1] === 'sys_ws_definition' ? !!nimbusApi[m[2]] : !!nimbusOps[m[2]];
        m = name.match(/^sys_number_([0-9a-f]{32})$/);
        if (m) {
            var n = new GlideRecord('sys_number');
            return n.get(m[1]) && String(n.getValue('category')).indexOf('u_intune_img') === 0;
        }
        return false;
    }

    var x = new GlideRecord('sys_update_xml');
    x.addQuery('update_set.name', FROM);
    x.query();
    var moved = 0, kept = 0, byType = {};
    while (x.next()) {
        if (!isNimbus(x)) { kept++; continue; }
        var t = String(x.getValue('type') || 'other');
        byType[t] = (byType[t] || 0) + 1;
        x.setValue('update_set', toId);
        x.update();
        moved++;
    }
    var parts = [];
    for (var k in byType) parts.push(k + ' ' + byType[k]);
    gs.print('Moved ' + moved + ' Nimbus customer updates from "' + FROM + '" to "' + TO + '": ' + parts.join(', ') + '.');
    gs.print('Left in place (not Nimbus, untouched): ' + kept + '.');
})();
