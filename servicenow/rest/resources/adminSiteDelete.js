// Nimbus REST resource: POST /v1/admin/sites/delete (remove a site). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminSiteDelete', request, response);
})(request, response);
