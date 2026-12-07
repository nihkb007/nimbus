// Nimbus: what only a Nimbus Admin may do (before insert and update on task sequence versions,
// Windows versions and media). An ACL cannot see the value being saved, so the value rules live
// here; acls.json decides who may write the rows at all. A Nimbus Admin (x_intune_imaging_admin,
// held exactly in sys_user_has_role) passes; everyone else, a Nimbus Sequence Builder included:
// - task sequence versions: start as Draft; only Draft to Awaiting approval (submit) and back;
//   content changes only while Draft; never the approval fields.
// - Windows versions: New and Testing only, and never a change to an Approved or Retired one.
// - media: new rows are Available; the state never changes, and the Current row is never edited.
// Source of truth: servicenow/business_rules/roleLimits.js (deployed by nim_push.js and the add-on
// update set). The "approved versions are frozen" rule still applies to everyone.
(function executeRule(current, previous) {
    if (IntuneImagingUtil.isNimbusAdmin()) return;
    var isNew = current.operation() === 'insert' || !previous;
    var table = String(current.getTableName());
    function val(rec, f) { return rec ? String(rec.getValue(f) || '') : ''; }
    function changed(fields) {
        if (isNew) return [];
        var out = [];
        for (var i = 0; i < fields.length; i++) if (val(current, fields[i]) !== val(previous, fields[i])) out.push(fields[i]);
        return out;
    }
    var why = '';
    if (table === 'u_intune_img_sequence_version') {
        var now = val(current, 'u_state') || 'draft';
        var was = isNew ? '' : (val(previous, 'u_state') || 'draft');
        var content = ['u_name', 'u_sequence', 'u_version', 'u_steps', 'u_variables', 'u_gate', 'u_windows_release', 'u_windows_version', 'u_engine_version'];
        var submit = (was === 'draft' && now === 'awaiting_approval') || (was === 'awaiting_approval' && now === 'draft');
        if (isNew && now !== 'draft') why = 'A new task sequence version starts as Draft';
        else if (!isNew && now !== was && !submit) why = 'Only a Nimbus Admin can approve or retire a task sequence version';
        else if (!isNew && was !== 'draft' && changed(content).length) why = 'Only a Draft task sequence version can change (' + changed(content).join(', ') + '); move it back to Draft first';
        else if (isNew ? (val(current, 'u_approved_by') || val(current, 'u_approved_on')) : changed(['u_approved_by', 'u_approved_on']).length) why = 'Only a Nimbus Admin records an approval';
    } else if (table === 'u_intune_img_windows_version') {
        var open = ['new', 'testing'];
        var st = val(current, 'u_status') || 'new';
        var prev = isNew ? '' : (val(previous, 'u_status') || 'new');
        if (open.indexOf(st) < 0) why = 'Only a Nimbus Admin can approve or retire a Windows version';
        else if (!isNew && open.indexOf(prev) < 0) why = 'Only a Nimbus Admin can change an approved or retired Windows version';
    } else if (table === 'u_intune_img_media') {
        var ms = val(current, 'u_state') || 'available';
        var mw = isNew ? '' : (val(previous, 'u_state') || 'available');
        if (isNew ? ms !== 'available' : ms !== mw) why = 'Only a Nimbus Admin can change the boot media state';
        else if (!isNew && mw === 'current') why = 'Only a Nimbus Admin can change the Current boot media';
    }
    if (!why) return;
    gs.addErrorMessage(why + '.');
    current.setAbortAction(true);
})(current, previous);
