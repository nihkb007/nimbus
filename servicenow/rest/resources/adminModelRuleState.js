// Nimbus REST resource: POST /v1/admin/models/rules/state { id, state: active|off, why } (switches one learned rule off or on again, with a reason). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminModelRuleState', request, response);
})(request, response);
