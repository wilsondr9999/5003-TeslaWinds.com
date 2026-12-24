<%@ Page Language="VB" %>
<script runat="server">
    ' Sends old bookmarks that name default.aspx to the new page, keeping their settings.
    Protected Sub Page_Load(ByVal sender As Object, ByVal e As System.EventArgs) Handles Me.Load
        Response.Redirect("index.html" & Request.Url.Query, True)
    End Sub
</script>
