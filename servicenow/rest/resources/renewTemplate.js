// Nimbus REST resource: POST /v1/admin/package/template (Admin enrollment package template). Signed-in Nimbus Admin, checked in IntuneImagingRenew.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('renewTemplate', request, response);
})(request, response);
