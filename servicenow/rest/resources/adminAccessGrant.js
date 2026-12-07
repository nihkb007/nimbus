// Nimbus REST resource: POST /v1/admin/access (grant an Imaging role to a person or group). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminAccessGrant', request, response);
})(request, response);
