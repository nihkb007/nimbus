// Nimbus: personal and vendor tech code rows (u_kind techcode or vendor) are never read through a
// list, a form, an export, a report or the Table API, by anyone, admins included. They hold a keyed
// hash of the code, the sealed copy for Show My Code, a vendor's email and phone, and the last uses.
// Every legitimate read goes through IntuneImagingMenu (and the site delete check in
// IntuneImagingAdmin), which query with setWorkflow(false) and so skip this rule. Everything else
// still sees the grant and pin rows. The field ACLs in acls.json (deny read on u_code_hash and
// u_code_copy, admin only for the vendor email and phone) ship in the ACL update set as a second layer.
// Source of truth: servicenow/business_rules/codeRowsHidden.js (deployed by nim_push.js and the
// add-on update set).
(function executeRule(current, previous) {
    current.addEncodedQuery('u_kindNOT INtechcode,vendor^ORu_kindISEMPTY');
})(current, previous);
