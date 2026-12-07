// Nimbus REST resource: GET /v1/admin/locations (locations a site maps to). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminLocations', request, response);
})(request, response);
