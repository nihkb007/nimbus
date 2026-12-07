// Nimbus, DEV ONLY: move the Nimbus ACL captures out of an unrelated update set.
//
// On 2026-10-03 the ACL script ran while Nick's current update set was
// "20260930-gt-correctProductCodeDupeCheck", so ServiceNow recorded the 83 Nimbus ACLs and their
// 90 role links (173 customer updates) in it. If that set were ever moved to TEST or Prod, it would
// carry Nimbus ACLs with it. This moves exactly those 173 rows into their own dev-only Nimbus set.
//
// Run in Scripts - Background on exampledev. Updates only, deletes nothing, safe to run twice.
// TEST and Prod never use this: they get the full Nimbus add-on update set (dist/Nimbus_addon_*.xml).
(function () {
    if (gs.getProperty('instance_name') !== 'exampledev') {
        gs.print('STOP: this script is for dev (exampledev) only. Nothing was changed.');
        return;
    }
    var FROM = '20260930-gt-correctProductCodeDupeCheck';
    var TO = 'Nimbus ACLs (dev only, never move to TEST or Prod)';

    var to = new GlideRecord('sys_update_set');
    to.addQuery('name', TO);
    to.query();
    var toId;
    if (to.next()) {
        toId = to.getUniqueValue();
    } else {
        to.initialize();
        to.setValue('name', TO);
        to.setValue('state', 'in progress');
        to.setValue('description', 'Nimbus add-on ACLs and role links captured on dev on 2026-10-03. ' +
            'Dev only: TEST and Prod get the full Nimbus add-on update set instead. Do not complete or move this set.');
        toId = to.insert();
    }

    var x = new GlideRecord('sys_update_xml');
    x.addQuery('update_set.name', FROM);
    var q = x.addQuery('target_name', 'STARTSWITH', 'u_intune_img');
    q.addOrCondition('target_name', 'CONTAINS', 'Nimbus');
    x.query();
    var moved = 0, skipped = 0;
    while (x.next()) {
        if (String(x.getValue('name')).indexOf('sys_security_acl') !== 0) { skipped++; continue; }
        x.setValue('update_set', toId);
        x.update();
        moved++;
    }
    gs.print('Moved ' + moved + ' Nimbus ACL captures from "' + FROM + '" to "' + TO + '" (expected 173). ' +
        'Left in place (not ACLs): ' + skipped + '.');
})();
