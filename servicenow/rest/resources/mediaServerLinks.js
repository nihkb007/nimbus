// Nimbus REST resource: POST /v1/media/server-links (Send New Links to a Nimbus Server, encrypted to its key). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('mediaServerLinks', request, response);
})(request, response);
