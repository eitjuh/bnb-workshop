// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {externalEuint256} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {HackUSD} from "../src/HackUSD.sol";
import {ConfidentialHackUSD} from "../src/ConfidentialHackUSD.sol";
import {CrackTheVault} from "../src/CrackTheVault.sol";

contract CrackTheVaultTest is TestFhevm {
    HackUSD internal hUSD;
    ConfidentialHackUSD internal cHUSD;
    CrackTheVault internal vault;
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    // A password is packed into 256 bits, like bytes32("..."). The SDK client does the same.
    // forge-lint: disable-next-line(unsafe-typecast)
    uint256 internal constant PASSWORD = uint256(bytes32("open sesame"));

    function setUp() public override {
        super.setUp();
        hUSD = new HackUSD();
        cHUSD = new ConfidentialHackUSD(hUSD);
        vault = new CrackTheVault(cHUSD);

        // The owner (this test contract) sets the password, encrypted
        (externalEuint256 pw, bytes memory proof) = encryptUint256(PASSWORD, address(vault), address(this));
        vault.setPassword(pw, proof);

        // Fill the vault with 100 cHUSD (100e6 = 100 with 6 decimals)
        hUSD.mint(address(this), 100e6);
        hUSD.approve(address(cHUSD), 100e6);
        cHUSD.wrap(address(vault), 100e6);
    }

    function test_wrongPasswordGetsNothing() public {
        _guess(alice, "password123");
        assertFalse(decrypt(vault.resultOf(alice), address(vault), "alice"));
        assertEq(decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), "alice"), 0);
    }

    function test_rightPasswordTakesTheVault() public {
        _guess(alice, "open sesame");
        assertTrue(decrypt(vault.resultOf(alice), address(vault), "alice"));
        assertEq(decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), "alice"), 100e6);
    }

    function test_secondWinnerGetsNothing() public {
        _guess(alice, "open sesame");
        _guess(bob, "open sesame");
        assertTrue(decrypt(vault.resultOf(bob), address(vault), "bob"));
        assertEq(decrypt(cHUSD.confidentialBalanceOf(bob), address(cHUSD), "bob"), 0);
    }

    function test_bobCannotReadAliceResult() public {
        _guess(alice, "open sesame");
        vm.expectRevert();
        this.decryptResultAs(alice, "bob");
    }

    function test_storageHoldsNoPassword() public view {
        // A `string private password` would be readable here. This slot holds only a handle.
        bytes32 slot0 = vm.load(address(vault), bytes32(uint256(0)));
        assertTrue(slot0 != bytes32(0));
        assertTrue(uint256(slot0) != PASSWORD);
    }

    function test_onlyOwnerSetsPasswordOnce() public {
        (externalEuint256 pw, bytes memory proof) = encryptUint256(1, address(vault), alice);
        vm.prank(alice);
        vm.expectRevert(CrackTheVault.NotOwner.selector);
        vault.setPassword(pw, proof);

        (pw, proof) = encryptUint256(1, address(vault), address(this));
        vm.expectRevert(CrackTheVault.PasswordAlreadySet.selector);
        vault.setPassword(pw, proof);
    }

    function decryptResultAs(address player, string memory user) external returns (bool) {
        return decrypt(vault.resultOf(player), address(vault), user);
    }

    function _guess(address player, bytes32 attempt) internal {
        (externalEuint256 g, bytes memory proof) = encryptUint256(uint256(attempt), address(vault), player);
        vm.prank(player);
        vault.guess(g, proof);
    }
}
