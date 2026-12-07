// Nimbus REST resource: GET /v1/media (Media list). Signed-in Nimbus Technician, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('mediaList', request, response);
})(request, response);
