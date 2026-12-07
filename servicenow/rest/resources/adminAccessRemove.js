// Nimbus REST resource: POST /v1/admin/access/remove (remove a direct Imaging role grant). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminAccessRemove', request, response);
})(request, response);
