// Nimbus REST resource: GET /v1/admin/models/rules[?model=<maker|model>] (the rules learned per model, active and switched off). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminModelRules', request, response);
})(request, response);
