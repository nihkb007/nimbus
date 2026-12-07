// Nimbus REST resource: POST /v1/admin/sources/learned/remove (removes an office address learned from imaging; it stays removed). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminLearnedRemove', request, response);
})(request, response);
