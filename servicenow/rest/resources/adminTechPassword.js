// Nimbus REST resource: POST /v1/admin/tech-password (the global tech password). Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminTechPassword', request, response);
})(request, response);
