// Nimbus: approved versions are frozen (before update on u_intune_img_sequence_version).
// An approved or retired version keeps its steps, variables, ready check and pins; it can only go
// to Retired. Make a new version instead (it needs admin approval). Source of truth:
// servicenow/business_rules/frozenVersions.js (deployed by nim_push.js).
(function executeRule(current, previous) {
    var was = String(previous.getValue('u_state') || '');
    if (was !== 'approved' && was !== 'retired') return;
    var frozen = ['u_sequence', 'u_version', 'u_steps', 'u_variables', 'u_gate', 'u_windows_release', 'u_windows_version', 'u_engine_version'];
    var changed = [];
    for (var i = 0; i < frozen.length; i++) {
        if (String(current.getValue(frozen[i]) || '') !== String(previous.getValue(frozen[i]) || '')) changed.push(frozen[i]);
    }
    var now = String(current.getValue('u_state') || '');
    var badState = now !== was && !(was === 'approved' && now === 'retired');
    if (!changed.length && !badState) return;
    gs.addErrorMessage('This task sequence version is ' + was + ' and cannot change' +
        (changed.length ? ' (' + changed.join(', ') + ')' : ' state to ' + now) + '. Make a new version instead.');
    current.setAbortAction(true);
})(current, previous);
